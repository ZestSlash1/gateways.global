import { allRows } from '@/lib/postgrest'
import 'server-only'

import { gunzipSync, inflateRawSync } from 'node:zlib'
import { supabase } from '@/lib/supabase'
import { parseDmarcAggregateXml, type DmarcRecordEntry } from '@/lib/server/dmarc-analyzer'

/**
 * DMARC aggregate (rua) reports. Receivers mail one report per domain per
 * day to postmaster@<domain>, which mailcow delivers to a scanned mailbox;
 * the bounce scanner hands each report's XML to storeDmarcReportXml() and
 * the Domains tab shows summarizeDmarcReports() per sending domain.
 */

/** Cap on a decompressed report, so a hostile archive can't exhaust memory. */
const MAX_REPORT_BYTES = 20 * 1024 * 1024

export interface MailAttachment {
  filename?: string
  contentType?: string
  content: Buffer
}

/**
 * Files inside a .zip archive (stored or deflated). Google sends its reports
 * as single-file zips. Sizes come from the central directory, so archives
 * written with data descriptors (zero sizes in the local header) work too.
 */
export function unzipEntries(zip: Buffer): Buffer[] {
  let eocd = -1
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('not a zip archive')

  const entries = zip.readUInt16LE(eocd + 10)
  let ptr = zip.readUInt32LE(eocd + 16)
  const files: Buffer[] = []
  for (let n = 0; n < entries; n++) {
    if (zip.readUInt32LE(ptr) !== 0x02014b50) throw new Error('corrupt zip central directory')
    const method = zip.readUInt16LE(ptr + 10)
    const compressedSize = zip.readUInt32LE(ptr + 20)
    const nameLength = zip.readUInt16LE(ptr + 28)
    const localOffset = zip.readUInt32LE(ptr + 42)
    const name = zip.toString('utf8', ptr + 46, ptr + 46 + nameLength)
    ptr += 46 + nameLength + zip.readUInt16LE(ptr + 30) + zip.readUInt16LE(ptr + 32)
    if (name.endsWith('/')) continue

    const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28)
    const data = zip.subarray(dataStart, dataStart + compressedSize)
    if (method === 0) files.push(Buffer.from(data))
    else if (method === 8) files.push(inflateRawSync(data, { maxOutputLength: MAX_REPORT_BYTES }))
    else throw new Error(`unsupported zip compression method ${method}`)
  }
  return files
}

/**
 * The DMARC aggregate report XML carried by a message's attachments (.zip,
 * .gz or plain .xml). An empty result means the message isn't a report.
 */
export function extractReportXml(attachments: MailAttachment[]): string[] {
  const reports: string[] = []
  for (const attachment of attachments) {
    const name = (attachment.filename || '').toLowerCase()
    const type = (attachment.contentType || '').toLowerCase()
    let files: Buffer[] = []
    try {
      if (name.endsWith('.zip') || (type.includes('zip') && !type.includes('gzip'))) {
        files = unzipEntries(attachment.content)
      } else if (name.endsWith('.gz') || type.includes('gzip')) {
        files = [gunzipSync(attachment.content, { maxOutputLength: MAX_REPORT_BYTES })]
      } else if (name.endsWith('.xml') || type.includes('xml')) {
        files = [attachment.content]
      }
    } catch (err) {
      console.warn(`[dmarc-reports] Could not unpack attachment ${attachment.filename || type}:`, err instanceof Error ? err.message : err)
      continue
    }
    for (const file of files) {
      const xml = file.toString('utf8')
      if (xml.includes('<feedback')) reports.push(xml)
    }
  }
  return reports
}

/**
 * Parses and stores one report. Receivers resend the same report now and
 * then, so a report already stored (same reporter + report id) is skipped.
 * Returns false for XML that doesn't name the domain it reports on.
 */
export async function storeDmarcReportXml(xml: string): Promise<boolean> {
  if (!supabase) throw new Error('Database not configured')
  const report = parseDmarcAggregateXml(xml)
  const domain = report.policyPublished.domain.trim().toLowerCase()
  if (!domain) return false
  const { error } = await supabase.from('dmarc_reports').upsert(
    {
      org_name: report.orgName,
      report_id: report.reportId,
      domain,
      date_begin: report.dateRange.begin,
      date_end: report.dateRange.end,
      total_count: report.totalMessages,
      pass_count: report.passCount,
      fail_count: report.failCount,
      raw_summary: { policy: report.policyPublished.policy, records: report.records },
    },
    { onConflict: 'domain,org_name,report_id', ignoreDuplicates: true }
  )
  if (error) throw new Error(`Could not store DMARC report ${report.reportId}: ${error.message}`)
  return true
}

// ---------------------------------------------------------------------------
// Per-domain summary
// ---------------------------------------------------------------------------

export const DMARC_WINDOW_DAYS = 14

export interface StoredDmarcReport {
  org_name: string
  end_at: string
  records: DmarcRecordEntry[]
}

export interface DmarcSource {
  sourceIp: string
  messages: number
  failed: number
}

export type DmarcHealth = 'no_data' | 'healthy' | 'watch' | 'action'

export interface DmarcDomainSummary {
  windowDays: number
  reports: number
  /** Who sent reports, e.g. google.com, Yahoo, Outlook.com. */
  reporters: string[]
  /** Mail that receivers saw from this server's sending IP. */
  ours: { messages: number; failed: number }
  /** Mail using this domain from anywhere else, most messages first. */
  others: DmarcSource[]
  lastReportAt: string | null
  health: DmarcHealth
}

/** Below this many messages a failure percentage is noise, so only counts are judged. */
const DMARC_MIN_SAMPLE = 20
/** Share of this server's mail failing DMARC that means auth is broken. */
const DMARC_OWN_FAIL_ACTION = 0.05
/** Failing messages from this server that are worth fixing whatever the rate. */
const DMARC_OWN_FAILED_ACTION = 25
/** Failing mail from other servers (spoofing, or a tool sending as the domain) worth a look. */
const DMARC_OTHERS_FAILED_WATCH = 10

/**
 * The verdict shown next to the domain on the Domains tab.
 *
 *   no_data  no reports yet (normal for a day or two after sending starts)
 *   healthy  nothing to do
 *   watch    worth a look, not urgent
 *   action   fix something now
 *
 * This server's SPF and DKIM are set up correctly, so its own failures mean
 * something broke (a DKIM key mismatch after a mail server change, a From
 * domain that isn't signed). Other servers that *pass* are almost always
 * forwarders keeping the DKIM signature intact, so they are ignored; other
 * servers that *fail* are spoofing or a forgotten tool -- p=quarantine
 * already protects recipients, so that's only worth watching.
 */
export function classifyDmarcHealth(summary: Omit<DmarcDomainSummary, 'health'>): DmarcHealth {
  if (summary.reports === 0) return 'no_data'

  const { messages, failed } = summary.ours
  const ownFailRate = messages > 0 ? failed / messages : 0
  if (failed >= DMARC_OWN_FAILED_ACTION || (messages >= DMARC_MIN_SAMPLE && ownFailRate >= DMARC_OWN_FAIL_ACTION)) {
    return 'action'
  }

  const othersFailed = summary.others.reduce((sum, source) => sum + source.failed, 0)
  if (failed > 0 || othersFailed >= DMARC_OTHERS_FAILED_WATCH) return 'watch'
  return 'healthy'
}

export function summarizeDmarcReports(
  rows: StoredDmarcReport[],
  ownIps: string[],
  windowDays: number = DMARC_WINDOW_DAYS
): DmarcDomainSummary {
  const own = new Set(ownIps)
  const ours = { messages: 0, failed: 0 }
  const others = new Map<string, DmarcSource>()
  const reporters = new Set<string>()
  let lastReportAt: string | null = null

  for (const row of rows) {
    reporters.add(row.org_name)
    if (!lastReportAt || row.end_at > lastReportAt) lastReportAt = row.end_at
    for (const record of row.records || []) {
      const failed = record.dmarcPass ? 0 : record.count
      if (own.has(record.sourceIp)) {
        ours.messages += record.count
        ours.failed += failed
        continue
      }
      const source = others.get(record.sourceIp) || { sourceIp: record.sourceIp, messages: 0, failed: 0 }
      source.messages += record.count
      source.failed += failed
      others.set(record.sourceIp, source)
    }
  }

  const summary = {
    windowDays,
    reports: rows.length,
    reporters: Array.from(reporters).sort(),
    ours,
    others: Array.from(others.values()).sort((a, b) => b.messages - a.messages),
    lastReportAt,
  }
  return { ...summary, health: classifyDmarcHealth(summary) }
}

/** Summary of the last DMARC_WINDOW_DAYS of stored reports for one domain. */
export async function loadDmarcSummary(domain: string, ownIps: string[]): Promise<DmarcDomainSummary> {
  if (!supabase) return summarizeDmarcReports([], ownIps)
  const since = new Date(Date.now() - DMARC_WINDOW_DAYS * 24 * 3600 * 1000).toISOString()
  const { data, error } = await allRows(supabase
    .from('dmarc_reports')
    .select('org_name, date_end, raw_summary')
    .eq('domain', domain)
    .gte('date_end', since))
  if (error) throw new Error(`Could not load DMARC reports: ${error.message}`)
  const reports = data.map(row => ({
    org_name: row.org_name ?? 'Unknown reporter',
    end_at: row.date_end,
    records: row.raw_summary?.records ?? row.raw_summary,
  }))
  // Legacy aggregate-only summaries cannot prove per-source alignment.
  return summarizeDmarcReports(reports.filter(row => Array.isArray(row.records) && row.records.length), ownIps)
}
