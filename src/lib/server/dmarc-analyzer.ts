import 'server-only'

import { parseDmarc, type ParsedDmarc } from './sending-domains'

/**
 * DMARC Alignment & Aggregate Report Analyzer (RFC 7489)
 *
 * Enforces Google & Yahoo 2026 bulk-sender alignment standards:
 * - RFC 5322 From domain must align with DKIM d= domain and/or SPF MailFrom domain.
 * - rua= report destination must be published and non-placeholder.
 * - Ingests and analyzes RFC 7489 XML aggregate feedback reports.
 */

export interface DmarcAlignmentInput {
  fromAddress: string
  dkimDomain?: string
  dkimPass?: boolean
  spfDomain?: string
  spfPass?: boolean
  adkim?: 'r' | 's'
  aspf?: 'r' | 's'
  policy?: 'none' | 'quarantine' | 'reject'
}

export interface DmarcAlignmentResult {
  fromDomain: string
  dkimAligned: boolean
  dkimPass: boolean
  spfAligned: boolean
  spfPass: boolean
  dmarcPass: boolean
  disposition: 'none' | 'quarantine' | 'reject'
  summary: string
}

export interface DmarcRecordEntry {
  sourceIp: string
  count: number
  disposition: string
  headerFrom: string
  dkimDomain?: string
  dkimResult?: string
  spfDomain?: string
  spfResult?: string
  dmarcPass: boolean
}

export interface DmarcAggregateReport {
  orgName: string
  reportId: string
  email: string
  dateRange: {
    begin: string
    end: string
  }
  policyPublished: {
    domain: string
    adkim: string
    aspf: string
    policy: string
    pct: number
  }
  totalMessages: number
  passCount: number
  failCount: number
  passRatePercent: number
  failingIps: string[]
  records: DmarcRecordEntry[]
}

/**
 * Extracts the base organizational domain for standard multi-level domains.
 * (e.g. mail.getgatewaysglobal.com -> getgatewaysglobal.com)
 */
export function getOrganizationalDomain(hostname: string): string {
  const parts = hostname.toLowerCase().trim().replace(/\.$/, '').split('.')
  if (parts.length <= 2) return parts.join('.')

  // Common second-level domains (e.g. co.uk, com.au)
  const commonSlds = new Set(['co.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'co.nz'])
  const lastTwo = parts.slice(-2).join('.')
  if (commonSlds.has(lastTwo)) {
    return parts.slice(-3).join('.')
  }

  return parts.slice(-2).join('.')
}

/**
 * Evaluates DMARC identifier alignment per RFC 7489.
 */
export function verifyDmarcAlignment(input: DmarcAlignmentInput): DmarcAlignmentResult {
  const fromDomain = input.fromAddress.includes('@')
    ? input.fromAddress.split('@')[1].toLowerCase().trim()
    : input.fromAddress.toLowerCase().trim()

  const fromOrg = getOrganizationalDomain(fromDomain)
  const adkim = input.adkim || 'r'
  const aspf = input.aspf || 'r'
  const policy = input.policy || 'quarantine'

  // DKIM Alignment Check
  let dkimAligned = false
  if (input.dkimDomain) {
    const dkimClean = input.dkimDomain.toLowerCase().trim()
    if (adkim === 's') {
      dkimAligned = dkimClean === fromDomain
    } else {
      dkimAligned = getOrganizationalDomain(dkimClean) === fromOrg
    }
  }
  const dkimEffectivePass = Boolean(input.dkimPass && dkimAligned)

  // SPF Alignment Check
  let spfAligned = false
  if (input.spfDomain) {
    const spfClean = input.spfDomain.toLowerCase().trim()
    if (aspf === 's') {
      spfAligned = spfClean === fromDomain
    } else {
      spfAligned = getOrganizationalDomain(spfClean) === fromOrg
    }
  }
  const spfEffectivePass = Boolean(input.spfPass && spfAligned)

  // DMARC passes if at least one authenticated mechanism aligns with From:
  const dmarcPass = dkimEffectivePass || spfEffectivePass

  let disposition: 'none' | 'quarantine' | 'reject' = 'none'
  if (!dmarcPass) {
    disposition = policy
  }

  let summary: string
  if (dmarcPass) {
    const mechanisms: string[] = []
    if (dkimEffectivePass) mechanisms.push(`DKIM (d=${input.dkimDomain}, ${adkim === 's' ? 'strict' : 'relaxed'})`)
    if (spfEffectivePass) mechanisms.push(`SPF (domain=${input.spfDomain}, ${aspf === 's' ? 'strict' : 'relaxed'})`)
    summary = `DMARC PASS via aligned ${mechanisms.join(' and ')}.`
  } else {
    summary = `DMARC FAIL: neither DKIM nor SPF authenticated with aligned domain for ${fromDomain}. Action: ${disposition}.`
  }

  return {
    fromDomain,
    dkimAligned,
    dkimPass: dkimEffectivePass,
    spfAligned,
    spfPass: spfEffectivePass,
    dmarcPass,
    disposition,
    summary,
  }
}

function extractTagValue(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return match ? match[1].trim() : ''
}

/**
 * Parses RFC 7489 DMARC XML Aggregate Feedback Reports.
 */
export function parseDmarcAggregateXml(xml: string): DmarcAggregateReport {
  const orgName = extractTagValue(xml, 'org_name') || 'Unknown ESP'
  const reportId = extractTagValue(xml, 'report_id') || 'unknown-id'
  const email = extractTagValue(xml, 'email') || 'postmaster@unknown'

  const beginTimestamp = extractTagValue(xml, 'begin')
  const endTimestamp = extractTagValue(xml, 'end')

  const begin = beginTimestamp ? new Date(Number(beginTimestamp) * 1000).toISOString() : new Date().toISOString()
  const end = endTimestamp ? new Date(Number(endTimestamp) * 1000).toISOString() : new Date().toISOString()

  // Policy Published
  const policyBlock = xml.match(/<policy_published>([\s\S]*?)<\/policy_published>/i)?.[1] || ''
  const domain = extractTagValue(policyBlock, 'domain')
  const adkim = extractTagValue(policyBlock, 'adkim') || 'r'
  const aspf = extractTagValue(policyBlock, 'aspf') || 'r'
  const policy = extractTagValue(policyBlock, 'p') || 'none'
  const pctStr = extractTagValue(policyBlock, 'pct')
  const pct = pctStr ? Number(pctStr) : 100

  // Records
  const records: DmarcRecordEntry[] = []
  const recordMatches = xml.matchAll(/<record>([\s\S]*?)<\/record>/gi)

  let totalMessages = 0
  let passCount = 0
  let failCount = 0
  const failingIpsSet = new Set<string>()

  for (const match of recordMatches) {
    const block = match[1]
    const sourceIp = extractTagValue(block, 'source_ip')
    const countStr = extractTagValue(block, 'count')
    const count = countStr ? Number(countStr) : 1
    const disposition = extractTagValue(block, 'disposition') || 'none'
    const headerFrom = extractTagValue(block, 'header_from') || domain

    const policyEvaluatedBlock = block.match(/<policy_evaluated>([\s\S]*?)<\/policy_evaluated>/i)?.[1] || ''
    const policyDkim = extractTagValue(policyEvaluatedBlock, 'dkim').toLowerCase()
    const policySpf = extractTagValue(policyEvaluatedBlock, 'spf').toLowerCase()

    // DKIM & SPF auth results from <auth_results>
    const authResultsBlock = block.match(/<auth_results>([\s\S]*?)<\/auth_results>/i)?.[1] || ''
    const dkimBlock = authResultsBlock.match(/<dkim>([\s\S]*?)<\/dkim>/i)?.[1] || ''
    const dkimDomain = extractTagValue(dkimBlock, 'domain')
    const dkimResult = extractTagValue(dkimBlock, 'result')

    // SPF auth result
    const spfBlock = authResultsBlock.match(/<spf>([\s\S]*?)<\/spf>/i)?.[1] || ''
    const spfDomain = extractTagValue(spfBlock, 'domain')
    const spfResult = extractTagValue(spfBlock, 'result')

    // Evaluate DMARC pass/fail for this record:
    // Receiver evaluation in <policy_evaluated> is authoritative; fallback to our alignment check.
    const receiverEvaluatedPass = (policyDkim === 'pass' || policySpf === 'pass') && disposition === 'none'

    const dkimPass = dkimResult.toLowerCase() === 'pass'
    const spfPass = spfResult.toLowerCase() === 'pass'

    const alignment = verifyDmarcAlignment({
      fromAddress: headerFrom,
      dkimDomain: dkimDomain || undefined,
      dkimPass,
      spfDomain: spfDomain || undefined,
      spfPass,
      adkim: adkim as 'r' | 's',
      aspf: aspf as 'r' | 's',
      policy: policy as 'none' | 'quarantine' | 'reject',
    })

    const isRecordPass = receiverEvaluatedPass || alignment.dmarcPass

    totalMessages += count
    if (isRecordPass) {
      passCount += count
    } else {
      failCount += count
      if (sourceIp) failingIpsSet.add(sourceIp)
    }

    records.push({
      sourceIp,
      count,
      disposition,
      headerFrom,
      dkimDomain: dkimDomain || undefined,
      dkimResult: dkimResult || undefined,
      spfDomain: spfDomain || undefined,
      spfResult: spfResult || undefined,
      dmarcPass: isRecordPass,
    })
  }

  const passRatePercent = totalMessages > 0 ? Number(((passCount / totalMessages) * 100).toFixed(2)) : 100

  return {
    orgName,
    reportId,
    email,
    dateRange: { begin, end },
    policyPublished: {
      domain,
      adkim,
      aspf,
      policy,
      pct,
    },
    totalMessages,
    passCount,
    failCount,
    passRatePercent,
    failingIps: Array.from(failingIpsSet),
    records,
  }
}

/**
 * Validates public DMARC record configuration against 2026 bulk sender criteria.
 */
export function auditDmarcRecord(domain: string, recordText?: string): {
  compliant: boolean
  warnings: string[]
  errors: string[]
  parsed: ParsedDmarc | null
} {
  const warnings: string[] = []
  const errors: string[] = []

  if (!recordText) {
    errors.push(`No DMARC record published for ${domain}. Required by Google & Yahoo.`)
    return { compliant: false, warnings, errors, parsed: null }
  }

  const parsed = parseDmarc(recordText)

  if (!parsed.policy) {
    errors.push('Missing required p= policy.')
  } else if (!['none', 'quarantine', 'reject'].includes(parsed.policy)) {
    errors.push(`Invalid p=${parsed.policy} policy. Must be none, quarantine, or reject.`)
  } else if (parsed.policy === 'none') {
    warnings.push('p=none does not enforce protection against domain spoofing. Upgrade to p=quarantine once warmed.')
  }

  if (parsed.rua.length === 0) {
    warnings.push(`Missing rua= aggregate reporting address. Bulk senders cannot receive SPF/DKIM alignment telemetry. Recommended: rua=mailto:postmaster@${domain}`)
  }

  if (parsed.invalidRua.length > 0) {
    errors.push(`Invalid or placeholder rua= address detected: ${parsed.invalidRua.join(', ')}`)
  }

  if (parsed.pct !== undefined && parsed.pct < 100) {
    warnings.push(`DMARC pct=${parsed.pct}% is less than 100%. Google 2026 bulk sender guidelines require full 100% enforcement.`)
  }

  const compliant = errors.length === 0

  return {
    compliant,
    warnings,
    errors,
    parsed,
  }
}
