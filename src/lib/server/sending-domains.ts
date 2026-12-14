import 'server-only'

import { promises as dnsPromises } from 'node:dns'
import { supabase } from '@/lib/supabase'
import { checkBlacklists, type BlacklistListing } from '@/lib/blacklist-check'
import { listMailcowDomains, getMailcowDkim, type MailcowDkimKey } from '@/lib/server/mailcow'
import { getLinkDomains, getPublicBaseUrl, refreshLinkDomains } from '@/lib/server/unsubscribe-link'
import { brandDomain } from '@/lib/link-hosts'
import { getDomainPostmasterData } from './postmaster-service'
import { loadDmarcSummary, type DmarcDomainSummary } from './dmarc-reports'
import type { DomainRegistryView, OnboardingStepRow } from '@/lib/onboarding-steps'
import type { SendingDomainState } from '@/lib/domain-ramp'

/**
 * Real state of every sending domain: which domains the mail server hosts,
 * whether their DNS matches what mailcow actually signs and sends with, and
 * what their mailboxes are doing. Replaces the Settings page's hardcoded
 * domain list, whose "reputation" was 98% whenever four records existed.
 */

export type DnsCheckType = 'SPF' | 'DKIM' | 'DMARC' | 'MX' | 'LINKS'
export type DnsCheckStatus = 'valid' | 'warning' | 'invalid'

export interface DnsCheck {
  type: DnsCheckType
  /** Host as typed into the DNS provider; '@' is the domain itself. */
  host: string
  recordType: 'TXT' | 'MX' | 'A'
  /** The value to publish. */
  expected: string
  /** What public DNS returns right now. */
  current: string[]
  status: DnsCheckStatus
  detail: string
}

export interface DomainMailbox {
  email: string
  status: 'active' | 'warming' | 'paused'
  rampDay: number | null
  dailyCap: number | null
  targetCap: number | null
  sentToday: number
}

export type SendingState = 'active' | 'resting' | 'no_mailboxes'

export interface SendingDomainReport {
  domain: string
  /** null when the mail server's API couldn't be reached. */
  inMailcow: boolean | null
  dkimSelector: string | null
  dkimBits: number | null
  dnsStatus: 'verified' | 'warning' | 'failed'
  checks: DnsCheck[]
  blocklists: { listed: boolean; incomplete: boolean; listings: BlacklistListing[] }
  mailboxes: DomainMailbox[]
  state: SendingState
  /** Today's combined warmup cap of the domain's non-paused mailboxes. */
  dailyCapacity: number
  sentToday: number
  recent: { windowDays: number; sent: number; bounced: number; bouncePercent: number | null }
  postmaster?: { reputation: string; spamRate: number | null } | null
  /** What receivers' DMARC aggregate reports say; null when they couldn't be read. */
  dmarcReports?: DmarcDomainSummary | null
  /** Where tracking and unsubscribe links in this domain's mail point. */
  linkBase: string
  /** The domain's row in the sending_domains registry (state, cap, onboarding checklist); null if not registered. */
  registry: DomainRegistryView | null
  checkedAt: string
}

export interface SendingDomainsOverview {
  mailcowReachable: boolean
  mailHost: string
  sendingIp: string | null
  domains: SendingDomainReport[]
}

const RECENT_WINDOW_DAYS = 7

const resolver = new dnsPromises.Resolver({ timeout: 3000, tries: 2 })

function isNoData(err: unknown): boolean {
  const code = (err as { code?: string })?.code
  return code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN'
}

/** TXT values at `host`; [] when none exist, null when the lookup itself failed. */
async function lookupTxt(host: string): Promise<string[] | null> {
  try {
    return (await resolver.resolveTxt(host)).map((chunks) => chunks.join(''))
  } catch (err) {
    return isNoData(err) ? [] : null
  }
}

async function lookupA(host: string): Promise<string[] | null> {
  try {
    return await resolver.resolve4(host)
  } catch (err) {
    return isNoData(err) ? [] : null
  }
}

async function lookupMx(host: string): Promise<Array<{ priority: number; exchange: string }> | null> {
  try {
    return (await resolver.resolveMx(host))
      .map((m) => ({ priority: m.priority, exchange: m.exchange.toLowerCase().replace(/\.$/, '') }))
      .sort((a, b) => a.priority - b.priority)
  } catch (err) {
    return isNoData(err) ? [] : null
  }
}

/** The host mailcow receives on (and that MX records should point to). */
export function getMailHost(): string {
  const configured = process.env.MAIL_HOSTNAME?.trim()
  if (configured) return configured.toLowerCase()
  const smtp = process.env.SMTP_HOST?.trim().toLowerCase()
  if (smtp && smtp.includes('.') && smtp !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(smtp)) return smtp
  return 'mx.gateways.global'
}

async function getSendingIp(mailHost: string): Promise<string | null> {
  const configured = (process.env.SENDING_IPS || '')
    .split(',')
    .map((s) => s.trim())
    .find((s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s))
  if (configured) return configured
  const ips = await lookupA(mailHost)
  return ips && ips.length > 0 ? ips[0] : null
}

// ---------------------------------------------------------------------------
// Pure record evaluation (exported for tests)
// ---------------------------------------------------------------------------

function ipToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0
}

export function ipv4InCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/')
  const bits = bitsRaw === undefined ? 32 : Number(bitsRaw)
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(base) || !Number.isInteger(bits) || bits < 0 || bits > 32) return false
  if (bits === 0) return true
  const mask = (~0 << (32 - bits)) >>> 0
  return (ipToInt(ip) & mask) === (ipToInt(base) & mask)
}

export function extractDkimPublicKey(txt: string): string | null {
  const match = txt.match(/(?:^|;)\s*p=([^;]*)/i)
  if (!match) return null
  const key = match[1].replace(/\s+/g, '')
  return key || null
}

export interface ParsedDmarc {
  policy: string | null
  rua: string[]
  invalidRua: string[]
  adkim?: 'r' | 's'
  aspf?: 'r' | 's'
  pct?: number
  sp?: string | null
}

export function parseDmarc(record: string): ParsedDmarc {
  const tags = new Map<string, string>()
  for (const part of record.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    tags.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim())
  }
  const rua = (tags.get('rua') || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
  const validUri = /^mailto:[^@\s<>]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(![0-9]+[kmgt]?)?$/i
  const isPlaceholder = (u: string) =>
    u.includes('<') ||
    u.includes('>') ||
    u.includes('example.com') ||
    u.includes('your-domain') ||
    u.includes('placeholder')
  const invalidRua = rua.filter((u) => !validUri.test(u) || isPlaceholder(u))

  const adkimRaw = tags.get('adkim')?.toLowerCase()
  const adkim: 'r' | 's' = adkimRaw === 's' ? 's' : 'r'

  const aspfRaw = tags.get('aspf')?.toLowerCase()
  const aspf: 'r' | 's' = aspfRaw === 's' ? 's' : 'r'

  const pctRaw = tags.get('pct')
  const pct = pctRaw !== undefined && !Number.isNaN(Number(pctRaw)) ? Number(pctRaw) : 100

  return {
    policy: tags.get('p')?.toLowerCase() || null,
    rua,
    invalidRua,
    adkim,
    aspf,
    pct,
    sp: tags.get('sp')?.toLowerCase() || null,
  }
}

type SpfLookup = { txt: typeof lookupTxt; a: typeof lookupA; mx: typeof lookupMx }

/**
 * Whether `domain`'s SPF record lets `ip` send. Handles ip4, a, mx, include
 * and redirect -- enough for mailcow-style records -- rather than just
 * checking that some "v=spf1" string exists.
 */
export async function spfAuthorizes(
  domain: string,
  ip: string,
  lookup: SpfLookup,
  depth = 0
): Promise<{ authorized: boolean; via?: string }> {
  if (depth > 5) return { authorized: false }
  const records = ((await lookup.txt(domain)) || []).filter((t) => /^v=spf1(\s|$)/i.test(t))
  if (records.length !== 1) return { authorized: false }

  const terms = records[0].split(/\s+/).slice(1)
  let redirect: string | null = null
  for (const term of terms) {
    const qualifier = /^[+?~-]/.test(term) ? term[0] : '+'
    const mech = term.replace(/^[+?~-]/, '').toLowerCase()
    if (mech.startsWith('redirect=')) {
      redirect = mech.slice('redirect='.length)
      continue
    }
    if (qualifier !== '+') continue

    if (mech.startsWith('ip4:') && ipv4InCidr(ip, mech.slice(4))) return { authorized: true, via: mech }

    const aMatch = mech.match(/^a(?::([^/]+))?(?:\/(\d+))?$/)
    if (aMatch) {
      const ips = (await lookup.a(aMatch[1] || domain)) || []
      if (ips.some((candidate) => ipv4InCidr(ip, `${candidate}/${aMatch[2] || 32}`))) return { authorized: true, via: 'a' }
      continue
    }

    const mxMatch = mech.match(/^mx(?::([^/]+))?(?:\/(\d+))?$/)
    if (mxMatch) {
      for (const mx of (await lookup.mx(mxMatch[1] || domain)) || []) {
        const ips = (await lookup.a(mx.exchange)) || []
        if (ips.some((candidate) => ipv4InCidr(ip, `${candidate}/${mxMatch[2] || 32}`))) {
          return { authorized: true, via: `mx (${mx.exchange})` }
        }
      }
      continue
    }

    if (mech.startsWith('include:')) {
      const inner = await spfAuthorizes(mech.slice('include:'.length), ip, lookup, depth + 1)
      if (inner.authorized) return { authorized: true, via: mech }
    }
  }
  if (redirect) return spfAuthorizes(redirect, ip, lookup, depth + 1)
  return { authorized: false }
}

// ---------------------------------------------------------------------------
// Per-record checks
// ---------------------------------------------------------------------------

const LOOKUP_FAILED = 'DNS lookup failed -- try again in a minute.'

async function checkSpf(domain: string, ip: string | null): Promise<DnsCheck> {
  const expected = ip ? `v=spf1 ip4:${ip} mx ~all` : 'v=spf1 mx ~all'
  const txt = await lookupTxt(domain)
  const base = { type: 'SPF' as const, host: '@', recordType: 'TXT' as const, expected }
  if (txt === null) return { ...base, current: [], status: 'warning', detail: LOOKUP_FAILED }

  const spf = txt.filter((t) => /^v=spf1(\s|$)/i.test(t))
  if (spf.length === 0) {
    return { ...base, current: [], status: 'invalid', detail: 'No SPF record. Receivers can\'t tell this server is allowed to send for the domain.' }
  }
  if (spf.length > 1) {
    return {
      ...base,
      current: spf,
      status: 'invalid',
      detail: `${spf.length} SPF records are published; receivers treat that as a permanent error. Merge them into one.`,
    }
  }
  if (!ip) {
    return { ...base, current: spf, status: 'warning', detail: 'SPF is published, but the sending IP could not be resolved to confirm it is authorized.' }
  }
  const result = await spfAuthorizes(domain, ip, { txt: lookupTxt, a: lookupA, mx: lookupMx })
  if (!result.authorized) {
    return { ...base, current: spf, status: 'invalid', detail: `SPF does not authorize the sending IP ${ip}. Mail from this domain fails SPF.` }
  }
  if (/(^|\s)\+?all(\s|$)/i.test(spf[0])) {
    return { ...base, current: spf, status: 'warning', detail: `Authorizes ${ip}, but "+all" lets anyone send as this domain. Use ~all.` }
  }
  return { ...base, current: spf, status: 'valid', detail: `Authorizes the sending IP ${ip} (via ${result.via}).` }
}

/** `keyKnown`: the mail server answered, so a null `key` really means it has none. */
export async function checkDkim(
  domain: string,
  key: MailcowDkimKey | null,
  keyKnown: boolean,
  lookupTxtFn: typeof lookupTxt = lookupTxt
): Promise<DnsCheck> {
  if (key) {
    const txt = await lookupTxtFn(`${key.selector}._domainkey.${domain}`)
    const base = { type: 'DKIM' as const, host: `${key.selector}._domainkey`, recordType: 'TXT' as const, expected: key.txt }
    if (txt === null) return { ...base, current: [], status: 'warning', detail: LOOKUP_FAILED }
    const published = txt.filter((t) => extractDkimPublicKey(t))
    if (published.length === 0) {
      return { ...base, current: [], status: 'invalid', detail: `No DKIM key at ${key.selector}._domainkey.${domain}. Mail is signed but receivers can't verify it.` }
    }
    const want = extractDkimPublicKey(key.txt)
    if (published.some((t) => extractDkimPublicKey(t) === want)) {
      if (key.bits !== null && key.bits < 1024) {
        return {
          ...base,
          current: published,
          status: 'invalid',
          detail: `DKIM key is only ${key.bits}-bit (selector "${key.selector}"). Bulk sender requirements reject RSA keys under 1024 bits; upgrade to a 2048-bit key.`,
        }
      }
      if (key.bits !== null && key.bits < 2048) {
        return {
          ...base,
          current: published,
          status: 'warning',
          detail: `Matches the ${key.bits}-bit key (selector "${key.selector}"), but Gmail bulk sender rules recommend at least a 2048-bit RSA key.`,
        }
      }
      return {
        ...base,
        current: published,
        status: 'valid',
        detail: `Matches the ${key.bits ? `${key.bits}-bit ` : ''}key the mail server signs with (selector "${key.selector}").`,
      }
    }
    return {
      ...base,
      current: published,
      status: 'invalid',
      detail: 'The published key does not match the key the mail server signs with, so DKIM fails. Replace it with the expected value.',
    }
  }

  if (keyKnown) {
    return {
      type: 'DKIM',
      host: 'dkim._domainkey',
      recordType: 'TXT',
      expected: 'Generate a DKIM key for this domain on the mail server first',
      current: [],
      status: 'invalid',
      detail: 'The mail server has no DKIM key for this domain, so its mail is unsigned.',
    }
  }

  // Mail server API unreachable: fall back to "is anything published".
  let lookupFailed = false
  for (const selector of ['dkim', 'default', 'mailcow', 'k1']) {
    const txt = await lookupTxtFn(`${selector}._domainkey.${domain}`)
    if (txt === null) lookupFailed = true
    const published = (txt || []).filter((t) => extractDkimPublicKey(t))
    if (published.length > 0) {
      return {
        type: 'DKIM',
        host: `${selector}._domainkey`,
        recordType: 'TXT',
        expected: '(mail server unreachable -- expected key unknown)',
        current: published,
        status: 'warning',
        detail: `A key is published under "${selector}", but it couldn't be compared with the mail server's signing key.`,
      }
    }
  }
  return {
    type: 'DKIM',
    host: 'dkim._domainkey',
    recordType: 'TXT',
    expected: '(mail server unreachable -- expected key unknown)',
    current: [],
    // Neither side could be read: that's unknown, not a record to fix.
    status: lookupFailed ? 'warning' : 'invalid',
    detail: lookupFailed
      ? `The mail server couldn't be reached and the DNS lookup failed, so DKIM couldn't be checked.`
      : 'No DKIM key found under the usual selectors.',
  }
}

async function checkDmarc(domain: string): Promise<DnsCheck> {
  const expected = `v=DMARC1; p=quarantine; rua=mailto:postmaster@${domain}; adkim=r; aspf=r`
  const base = { type: 'DMARC' as const, host: '_dmarc', recordType: 'TXT' as const, expected }
  const txt = await lookupTxt(`_dmarc.${domain}`)
  if (txt === null) return { ...base, current: [], status: 'warning', detail: LOOKUP_FAILED }
  const records = txt.filter((t) => /^v=dmarc1/i.test(t.trim()))
  if (records.length === 0) {
    return { ...base, current: [], status: 'invalid', detail: 'No DMARC record. Gmail and Yahoo require one from bulk senders.' }
  }
  if (records.length > 1) {
    return { ...base, current: records, status: 'invalid', detail: 'More than one DMARC record is published; receivers ignore both. Keep one.' }
  }
  const parsed = parseDmarc(records[0])
  if (!parsed.policy || !['none', 'quarantine', 'reject'].includes(parsed.policy)) {
    return { ...base, current: records, status: 'invalid', detail: 'The record has no valid p= policy.' }
  }
  if (parsed.invalidRua.length > 0) {
    const placeholder = parsed.invalidRua.find((u) => u.includes('<') || u.includes('>') || u.includes('example.com') || u.includes('your-domain'))
    return {
      ...base,
      current: records,
      status: 'warning',
      detail: placeholder
        ? `Policy is active, but the report address "${placeholder}" still contains a template placeholder, so DMARC reports go nowhere. Use mailto:postmaster@${domain}.`
        : `Policy is active, but "${parsed.invalidRua.join(', ')}" is not a valid report address.`,
    }
  }
  if (parsed.rua.length === 0) {
    return {
      ...base,
      current: records,
      status: 'warning',
      detail: `Policy is active (p=${parsed.policy}), but no DMARC aggregate report (rua=) address is published. Bulk senders must monitor aggregate reports to detect spoofing and alignment failures. Add rua=mailto:postmaster@${domain}.`,
    }
  }
  if (parsed.pct !== undefined && parsed.pct < 100) {
    return {
      ...base,
      current: records,
      status: 'warning',
      detail: `Policy applies to only ${parsed.pct}% of mail. Google 2026 bulk sender guidelines require 100% enforcement (pct=100 or omitted).`,
    }
  }
  if (parsed.policy === 'none') {
    return { ...base, current: records, status: 'warning', detail: 'p=none only monitors; spoofed mail is still delivered. Use p=quarantine once SPF and DKIM pass.' }
  }
  return {
    ...base,
    current: records,
    status: 'valid',
    detail: `Policy p=${parsed.policy}, reports to ${parsed.rua.map((u) => u.replace(/^mailto:/i, '')).join(', ')}, alignment: DKIM (${parsed.adkim || 'r'}), SPF (${parsed.aspf || 'r'}).`,
  }
}

async function checkMx(domain: string, mailHost: string, ip: string | null): Promise<DnsCheck> {
  const base = { type: 'MX' as const, host: '@', recordType: 'MX' as const, expected: `10 ${mailHost}` }
  const mx = await lookupMx(domain)
  if (mx === null) return { ...base, current: [], status: 'warning', detail: LOOKUP_FAILED }
  const current = mx.map((m) => `${m.priority} ${m.exchange}`)
  if (mx.length === 0) {
    return { ...base, current, status: 'invalid', detail: 'No MX record, so replies and bounces to this domain can\'t be delivered.' }
  }
  for (const m of mx) {
    if (m.exchange === mailHost) return { ...base, current, status: 'valid', detail: `Replies and bounces are delivered to ${mailHost}.` }
    if (ip && ((await lookupA(m.exchange)) || []).includes(ip)) {
      return { ...base, current, status: 'valid', detail: `Replies and bounces are delivered to this server (${m.exchange}).` }
    }
  }
  return { ...base, current, status: 'warning', detail: `MX points to ${mx[0].exchange}, not ${mailHost}, so replies and bounces never reach this server.` }
}

async function checkLinkHost(domain: string, ip: string | null): Promise<DnsCheck> {
  const host = `links.${domain}`
  const base = { type: 'LINKS' as const, host: 'links', recordType: 'A' as const, expected: ip || '(sending server IP)' }
  const a = await lookupA(host)
  if (a === null) return { ...base, current: [], status: 'warning', detail: LOOKUP_FAILED }
  if (a.length === 0) {
    return { ...base, current: [], status: 'invalid', detail: `Unsubscribe and tracking links in this domain's mail use ${host}, which doesn't resolve -- those links are dead.` }
  }
  if (ip && !a.includes(ip)) {
    return { ...base, current: a, status: 'invalid', detail: `${host} points to ${a.join(', ')}, not this server (${ip}), so unsubscribe links break.` }
  }
  return { ...base, current: a, status: 'valid', detail: `Unsubscribe and tracking links resolve to this server.` }
}

// ---------------------------------------------------------------------------
// Mailboxes and send history
// ---------------------------------------------------------------------------

interface WorkspaceMailbox {
  email: string
  domain: string
  status: 'active' | 'warming' | 'paused'
  daily_limit: number | null
}

interface WarmupRow {
  mailbox: string
  ramp_day: number | null
  daily_cap: number | null
  target_cap: number | null
  sent_today: number | null
  last_sent_date: string | null
}

async function loadMailboxes(): Promise<{ mailboxes: WorkspaceMailbox[]; warmup: Map<string, WarmupRow> }> {
  if (!supabase) return { mailboxes: [], warmup: new Map() }
  const [mbRes, wuRes] = await Promise.all([
    supabase.from('mailboxes').select('email, domain, status, daily_limit'),
    supabase.from('mailbox_warmup').select('mailbox, ramp_day, daily_cap, target_cap, sent_today, last_sent_date'),
  ])
  if (mbRes.error) throw new Error(`Could not load mailboxes: ${mbRes.error.message}`)
  const warmup = new Map<string, WarmupRow>()
  for (const row of (wuRes.data || []) as WarmupRow[]) warmup.set(row.mailbox.toLowerCase(), row)
  return {
    mailboxes: ((mbRes.data || []) as WorkspaceMailbox[]).map((m) => ({ ...m, email: m.email.toLowerCase() })),
    warmup,
  }
}

function emailDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() || ''
}

async function recentSends(domain: string): Promise<SendingDomainReport['recent']> {
  const empty = { windowDays: RECENT_WINDOW_DAYS, sent: 0, bounced: 0, bouncePercent: null }
  if (!supabase) return empty
  const since = new Date(Date.now() - RECENT_WINDOW_DAYS * 24 * 3600 * 1000).toISOString()
  // head+count: PostgREST caps plain selects at 1,000 rows.
  const [sentRes, bouncedRes] = await Promise.all([
    supabase
      .from('blast_queue')
      .select('id', { count: 'exact', head: true })
      .like('assigned_mailbox', `%@${domain}`)
      .in('status', ['sent', 'bounced'])
      .gte('sent_at', since),
    supabase
      .from('blast_queue')
      .select('id', { count: 'exact', head: true })
      .like('assigned_mailbox', `%@${domain}`)
      .eq('status', 'bounced')
      .gte('sent_at', since),
  ])
  const sent = sentRes.count || 0
  const bounced = bouncedRes.count || 0
  return { windowDays: RECENT_WINDOW_DAYS, sent, bounced, bouncePercent: sent > 0 ? Math.round((bounced / sent) * 1000) / 10 : null }
}

function summarizeMailboxes(domain: string, all: WorkspaceMailbox[], warmup: Map<string, WarmupRow>) {
  const today = new Date().toISOString().slice(0, 10)
  const mailboxes: DomainMailbox[] = all
    .filter((m) => emailDomain(m.email) === domain)
    .sort((a, b) => a.email.localeCompare(b.email))
    .map((m) => {
      const w = warmup.get(m.email)
      return {
        email: m.email,
        status: m.status,
        rampDay: w?.ramp_day ?? null,
        dailyCap: w?.daily_cap ?? m.daily_limit ?? null,
        targetCap: w?.target_cap ?? null,
        // sent_today is only rolled over on the next send, so a stale day's count isn't today's.
        sentToday: w && w.last_sent_date === today ? w.sent_today || 0 : 0,
      }
    })
  const sending = mailboxes.filter((m) => m.status !== 'paused')
  const state: SendingState = mailboxes.length === 0 ? 'no_mailboxes' : sending.length === 0 ? 'resting' : 'active'
  return {
    mailboxes,
    state,
    dailyCapacity: sending.reduce((sum, m) => sum + (m.dailyCap || 0), 0),
    sentToday: sending.reduce((sum, m) => sum + m.sentToday, 0),
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const STATE_ORDER: Record<SendingState, number> = { active: 0, no_mailboxes: 1, resting: 2 }

/** sending_domains rows with their onboarding checklist, by domain. A read failure leaves the map empty. */
async function loadRegistry(): Promise<Map<string, DomainRegistryView>> {
  const out = new Map<string, DomainRegistryView>()
  if (!supabase) return out
  const { data, error } = await supabase
    .from('sending_domains')
    .select('domain, state, daily_cap, ceiling_cap, approved_at, approved_by, aging_started_at, aging_days, domain_onboarding_steps(step, status, attempts, last_error, updated_at)')
  if (error) {
    console.error('[sending-domains] Could not load the domain registry:', error.message)
    return out
  }
  for (const r of (data || []) as Array<{
    domain: string; state: SendingDomainState; daily_cap: number; ceiling_cap: number; approved_at: string | null
    approved_by: string | null; aging_started_at: string | null; aging_days: number; domain_onboarding_steps: OnboardingStepRow[] | null
  }>) {
    out.set(r.domain.toLowerCase(), {
      state: r.state,
      dailyCap: r.daily_cap,
      ceilingCap: r.ceiling_cap,
      approvedAt: r.approved_at,
      approvedBy: r.approved_by,
      agingStartedAt: r.aging_started_at,
      agingDays: r.aging_days,
      steps: r.domain_onboarding_steps || [],
    })
  }
  return out
}

async function discoverDomains(
  mailboxes: WorkspaceMailbox[],
  registry: Map<string, DomainRegistryView> = new Map()
): Promise<{ domains: string[]; mailcowDomains: Set<string> | null }> {
  let mailcowDomains: Set<string> | null = null
  try {
    mailcowDomains = new Set((await listMailcowDomains()).map((d) => d.domain))
  } catch (err) {
    console.error('[sending-domains] Mail server API unreachable:', err)
  }
  // Registered domains show up while still onboarding, before mailcow knows them.
  const domains = new Set<string>([...(mailcowDomains || []), ...Array.from(registry.keys()).filter((d) => registry.get(d)!.state !== 'burned')])
  for (const m of mailboxes) {
    const d = emailDomain(m.email)
    if (d) domains.add(d)
  }
  return { domains: Array.from(domains), mailcowDomains }
}

/** Domain names and their sending state only -- no DNS lookups. */
export async function listSendingDomainNames(): Promise<Array<{ domain: string; state: SendingState }>> {
  const { mailboxes, warmup } = await loadMailboxes()
  const { domains } = await discoverDomains(mailboxes)
  return domains
    .map((domain) => ({ domain, state: summarizeMailboxes(domain, mailboxes, warmup).state }))
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.domain.localeCompare(b.domain))
}

export async function inspectSendingDomains(only?: string): Promise<SendingDomainsOverview> {
  const mailHost = getMailHost()
  const [{ mailboxes, warmup }, sendingIp, registry] = await Promise.all([loadMailboxes(), getSendingIp(mailHost), loadRegistry()])
  const { domains, mailcowDomains } = await discoverDomains(mailboxes, registry)
  const mailcowReachable = mailcowDomains !== null
  await refreshLinkDomains()
  const linkDomains = getLinkDomains()
  const brand = brandDomain(getPublicBaseUrl())

  const targets = only ? domains.filter((d) => d === only.toLowerCase().trim()) : domains
  if (only && targets.length === 0) targets.push(only.toLowerCase().trim())

  const reports = await Promise.all(
    targets.map(async (domain): Promise<SendingDomainReport> => {
      let dkimKey: MailcowDkimKey | null = null
      // A failed key read means "unknown", not "the server has no key".
      let dkimKnown = mailcowReachable
      if (mailcowReachable && mailcowDomains!.has(domain)) {
        dkimKey = await getMailcowDkim(domain).catch((err) => {
          console.error(`[domains] DKIM key read failed for ${domain}:`, err)
          dkimKnown = false
          return null
        })
      }
      // Registered sending domains (other than the brand, whose mail links to
      // the main app) are expected to serve links.<domain>, so onboarding
      // publishes its A record and verification checks it.
      const reg = registry.get(domain)
      const usesLinkHost = linkDomains.includes(domain) || (!!reg && reg.state !== 'burned' && domain !== brand)
      const [spf, dkim, dmarc, mx, links, blocklists, recent, postmasterData, dmarcReports] = await Promise.all([
        checkSpf(domain, sendingIp),
        checkDkim(domain, dkimKey, dkimKnown),
        checkDmarc(domain),
        checkMx(domain, mailHost, sendingIp),
        usesLinkHost ? checkLinkHost(domain, sendingIp) : Promise.resolve(null),
        checkBlacklists(domain).catch(() => ({ listed: false, incomplete: true, listings: [] as BlacklistListing[] })),
        recentSends(domain).catch(() => ({ windowDays: RECENT_WINDOW_DAYS, sent: 0, bounced: 0, bouncePercent: null })),
        getDomainPostmasterData(domain).catch(() => null),
        loadDmarcSummary(domain, sendingIp ? [sendingIp] : []).catch((err) => {
          console.error(`[domains] DMARC reports unavailable for ${domain}:`, err)
          return null
        }),
      ])
      const checks = [spf, dkim, dmarc, mx, ...(links ? [links] : [])]
      const dnsStatus = checks.some((c) => c.status === 'invalid')
        ? 'failed'
        : checks.some((c) => c.status === 'warning')
          ? 'warning'
          : 'verified'
      return {
        domain,
        inMailcow: mailcowReachable ? mailcowDomains!.has(domain) : null,
        dkimSelector: dkimKey?.selector ?? null,
        dkimBits: dkimKey?.bits ?? null,
        dnsStatus,
        checks,
        blocklists,
        ...summarizeMailboxes(domain, mailboxes, warmup),
        recent,
        postmaster: postmasterData ? { reputation: postmasterData.reputation, spamRate: postmasterData.userReportedSpamRate } : null,
        dmarcReports,
        linkBase: getPublicBaseUrl(`x@${domain}`),
        registry: registry.get(domain) ?? null,
        checkedAt: new Date().toISOString(),
      }
    })
  )

  reports.sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.domain.localeCompare(b.domain))
  return { mailcowReachable, mailHost, sendingIp, domains: reports }
}
