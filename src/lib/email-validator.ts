import * as XLSX from 'xlsx'
import { checkTypoDomain } from './typo-domain-check'
import type { MailboxCheck } from './mailbox-verdict'

export type ValidationStatus =
  /** A verifier confirmed the mailbox exists. Nothing else is "deliverable". */
  | 'deliverable'
  /** Well-formed, live domain, but the mailbox itself has not been confirmed. */
  | 'unverified'
  /** A verifier says the mailbox doesn't exist or is disabled. */
  | 'undeliverable'
  | 'role-account'
  | 'disposable'
  | 'likely-typo'
  | 'no-mail-server'
  | 'suppressed'
  | 'reserved'
  | 'invalid-syntax'
  | 'duplicate'
  | 'risky'

export interface RawValidationRow {
  email: string
  firstName?: string
  lastName?: string
  company?: string
  phone?: string
}

export interface ValidatedEmailRecord extends RawValidationRow {
  mailboxVerified?: boolean
  mailHost?: string
  route?: string
  evidence?: string
  id: string
  domain: string
  status: ValidationStatus
  score: number // 0-100
  reason: string
  typoOf?: string
  isFreeProvider: boolean
  isRoleAccount: boolean
  isDisposable: boolean
}

export interface ValidationCounts {
  total: number
  deliverable: number
  unverified: number
  undeliverable: number
  roleAccount: number
  disposable: number
  likelyTypo: number
  noMailServer: number
  suppressed: number
  reserved: number
  invalidSyntax: number
  duplicate: number
  risky: number
  freeProvider: number
  businessDomain: number
}

export interface BulkValidationProgress {
  phase: 'parsing' | 'local-checks' | 'dns-mx' | 'suppression' | 'mailbox' | 'complete'
  label: string
  completed: number
  total: number
  percent: number
  emailsPerSec: number | null
  etaSeconds: number | null
}

export interface BulkValidationSummary {
  records: ValidatedEmailRecord[]
  counts: ValidationCounts
  uniqueDomainsChecked: number
  durationMs: number
  hygieneScore: number | null // 0-100
  hygieneGrade: null | 'A' | 'B' | 'C' | 'D' | 'F'
  warnings: string[]
  /** False when no mailbox verifier is configured on the server. */
  mailboxVerification: { configured: boolean; provider: string | null; checked: number }
}

export interface BulkValidationOptions {
  suppressionDomain?: string
  domainBatchSize?: number
  suppressionBatchSize?: number
  domainConcurrency?: number
  /** Run the mailbox-existence pass (default true). */
  verifyMailboxes?: boolean
  provider?: string
  retryUnknown?: boolean
  /** Name shown on the provider's task list. */
  label?: string
  /** How often to ask the server about a running bulk job. */
  pollIntervalMs?: number
  signal?: AbortSignal
  onProgress?: (progress: BulkValidationProgress) => void
  fetchFn?: typeof fetch
}

// Curated high-confidence disposable / temporary / burner email domains
const DISPOSABLE_DOMAINS = new Set<string>([
  '10minutemail.com', '10minutemail.net', '10minutemail.org', '10minemail.com',
  '20minutemail.com', '20minutemail.it', '33mail.com', 'anonbox.net',
  'anonymbox.com', 'binkmail.com', 'bobmail.info', 'bofthew.com',
  'burnermail.io', 'byom.de', 'chacuo.net', 'crazymailing.com',
  'deadaddress.com', 'despam.it', 'devnullmail.com', 'discard.email',
  'discardmail.com', 'discardmail.de', 'disposable.com', 'disposableaddress.com',
  'disposableemailaddresses.com', 'disposableinbox.com', 'dispostable.com',
  'dodgeit.com', 'dodgit.com', 'dontreg.com', 'dontsendmespam.de',
  'dropmail.me', 'dump-email.info', 'dumpmail.de', 'dumpyemail.com',
  'e4ward.com', 'email60.com', 'emaildienst.de', 'emailfake.com',
  'emailias.com', 'emailigo.de', 'emailinfive.com', 'emailmiser.com',
  'emailondeck.com', 'emailsensei.com', 'emailtemporario.com.br', 'emailthe.net',
  'emailtmp.com', 'emailwarden.com', 'emailxfer.com', 'emz.net',
  'enterto.com', 'ephemail.net', 'etranquil.com', 'fakeinbox.com',
  'fakeinformation.com', 'fakemail.fr', 'fakemailgenerator.com', 'fastacura.com',
  'filzmail.com', 'fizmail.com', 'fleckens.hu', 'frapmail.com',
  'front14.org', 'fux0ringduh.com', 'garliclife.com', 'generator.email',
  'get1mail.com', 'get2mail.fr', 'getairmail.com', 'getmails.eu',
  'getnada.com', 'getonemail.com', 'getonemail.net', 'ghosttexter.de',
  'girlsundertheinfluence.com', 'gishpuppy.com', 'grr.la', 'guerrillamail.biz',
  'guerrillamail.com', 'guerrillamail.de', 'guerrillamail.info', 'guerrillamail.net',
  'guerrillamail.org', 'guerrillamailblock.com', 'harakirimail.com', 'hat-geld.de',
  'hatespam.org', 'hidemail.de', 'hmamail.com', 'hochsitze.com',
  'hotpop.com', 'hulapla.de', 'ieatspam.eu', 'ieatspam.info',
  'imails.info', 'inboxalias.com', 'inboxbear.com', 'inboxclean.com',
  'inboxclean.org', 'incognitomail.com', 'incognitomail.net', 'incognitomail.org',
  'insorg-mail.info', 'ipoo.org', 'irish2me.com', 'jetable.com',
  'jetable.fr.nf', 'jetable.net', 'jetable.org', 'jnxjn.com',
  'junk1e.com', 'kasmail.com', 'kaspop.com', 'keepmymail.com',
  'killmail.com', 'killmail.net', 'klzlk.com', 'koszmail.pl',
  'kurzepost.de', 'letthemeatspam.com', 'lhsdv.com', 'lifebyfood.com',
  'link2mail.net', 'litedrop.com', 'lol.ovpn.to', 'lookugly.com',
  'lopl.co.cc', 'lortemail.dk', 'lr78.com', 'm4ilweb.info',
  'maboard.com', 'mail-temporaire.fr', 'mail.by', 'mail.mezimages.net',
  'mail2rss.org', 'mail333.com', 'mail4trash.com', 'mailbidon.com',
  'mailblocks.com', 'mailbucket.org', 'mailcatch.com', 'maildrop.cc',
  'maileater.com', 'mailexpire.com', 'mailfa.tk', 'mailforspam.com',
  'mailfreeonline.com', 'mailguard.me', 'mailin8r.com', 'mailinater.com',
  'mailinator.com', 'mailinator.net', 'mailinator.org', 'mailinator2.com',
  'mailincubator.com', 'mailismagic.com', 'mailme.ir', 'mailme.lv',
  'mailmetrash.com', 'mailmoat.com', 'mailnesia.com', 'mailnull.com',
  'mailsac.com', 'mailshell.com', 'mailsiphon.com', 'mailslite.com',
  'mailtemp.info', 'mailtothis.com', 'mailtrash.net', 'mailzilla.com',
  'mailzilla.org', 'mbx.cc', 'mega.zik.dj', 'meinspamschutz.de',
  'meltmail.com', 'messagebeamer.de', 'mierdamail.com', 'mintemail.com',
  'moakt.com', 'moakt.ws', 'moburl.com', 'mohmal.com',
  'moncourrier.fr.nf', 'monemail.fr.nf', 'monmail.fr.nf', 'mt2009.com',
  'mt2014.com', 'mycleaninbox.net', 'mypartyclip.de', 'myphantomemail.com',
  'myspaceinc.com', 'myspaceinc.net', 'myspacepimpedup.com', 'mytemp.email',
  'mytempemail.com', 'mytrashmail.com', 'nada.email', 'neomailbox.com',
  'nepwk.com', 'nervmich.net', 'nervtmich.net', 'netmails.com',
  'netmails.net', 'netzidiot.de', 'neverbox.com', 'no-spam.ws',
  'nobulk.com', 'noclickemail.com', 'nogmailspam.info', 'nomail.xl.cx',
  'nomail2me.com', 'nomorespamemails.com', 'nospam.ze.tc', 'nospam4.us',
  'nospamfor.us', 'nospamthanks.info', 'notmailinator.com', 'nowmymail.com',
  'nurfuerspam.de', 'nwldx.com', 'objectmail.com',
  'obobbo.com', 'oneoffemail.com', 'onewaymail.com', 'online.ms',
  'oopi.org', 'ordinaryamerican.net', 'otherinbox.com', 'ourklips.com',
  'outlawspam.com', 'ovpn.to', 'owlpic.com', 'pancakemail.com',
  'pimpedupmyspace.com', 'pjjkp.com', 'plexolan.de',
  'politikerclub.de', 'poofy.org', 'pookmail.com', 'privacy.net',
  'proxymail.eu', 'prtnx.com', 'punkass.com', 'putthisinyourspamdatabase.com',
  'quickinbox.com', 'rcpt.at', 'recode.me', 'recursor.net',
  'regbypass.com', 'rejectmail.com', 'rhyta.com', 'rklips.com',
  'rmqkr.net', 'rppkn.com', 'rtrtr.com', 's0ny.net',
  'safe-mail.net', 'safersignup.de', 'safetymail.info', 'safetypost.de',
  'sandelf.de', 'saynotospams.com', 'selfdestructingmail.com', 'sendspamhere.com',
  'sharklasers.com', 'shiftmail.com', 'shitmail.me', 'shortmail.net',
  'sibmail.com', 'skeefmail.com', 'slaskpost.se', 'slopsbox.com',
  'smellfear.com', 'snakemail.com', 'sneakemail.com', 'snkmail.com',
  'sofimail.com', 'sofort-mail.de', 'sogetthis.com', 'soodonims.com',
  'spam.la', 'spam.su', 'spam4.me', 'spamavert.com',
  'spambob.com', 'spambob.net', 'spambob.org', 'spambog.com',
  'spambog.de', 'spambog.ru', 'spambox.info', 'spambox.irishspringrealty.com',
  'spambox.us', 'spamcannon.com', 'spamcannon.net', 'spamcero.com',
  'spamcon.org', 'spamcorptastic.com', 'spamcowboy.com', 'spamcowboy.net',
  'spamcowboy.org', 'spamday.com', 'spamex.com', 'spamfree24.com',
  'spamfree24.de', 'spamfree24.eu', 'spamfree24.info', 'spamfree24.net',
  'spamfree24.org', 'spamgourmet.com', 'spamgourmet.net', 'spamgourmet.org',
  'spamherelots.com', 'spamhereplease.com', 'spamhole.com', 'spamify.com',
  'spaminator.de', 'spamkill.info', 'spaml.com', 'spaml.de',
  'spammotel.com', 'spamobox.com', 'spamoff.de', 'spamslicer.com',
  'spamspot.com', 'spamthis.co.uk', 'spamthisplease.com', 'spamtrail.com',
  'speed.1s.fr', 'supergreatmail.com', 'supermailer.jp', 'suremail.info',
  'teewars.org', 'teleworm.com', 'teleworm.us', 'temp-mail.io',
  'temp-mail.org', 'temp-mail.ru', 'tempalias.com', 'tempe-mail.com',
  'tempemail.biz', 'tempemail.co.za', 'tempemail.com', 'tempemail.net',
  'tempinbox.co.uk', 'tempinbox.com', 'tempmail.com', 'tempmail.de',
  'tempmail.eu', 'tempmail.it', 'tempmail.net', 'tempmail.us',
  'tempmail2.com', 'tempmaildemo.com', 'tempmailer.com', 'tempmailer.de',
  'tempomail.fr', 'temporarily.de', 'temporarioemail.com.br', 'temporaryemail.net',
  'temporaryemail.us', 'temporaryforwarding.com', 'temporaryinbox.com', 'tempr.email',
  'thanksnospam.info', 'thankyou2010.com', 'thisisnotmyrealemail.com', 'throwawayemailaddress.com',
  'throwawaymail.com', 'tilien.com', 'tmailinator.com', 'tmpmail.net',
  'tmpmail.org', 'tradermail.info', 'trash-amil.com', 'trash-mail.at',
  'trash-mail.com', 'trash-mail.de', 'trash2009.com', 'trashemail.de',
  'trashmail.at', 'trashmail.com', 'trashmail.de', 'trashmail.me',
  'trashmail.net', 'trashmail.org', 'trashmail.ws', 'trashmailer.com',
  'trashymail.com', 'trashymail.net', 'trillianpro.com', 'turual.com',
  'twinmail.de', 'tyldd.com', 'uggsrock.com', 'upliftnow.com',
  'uplipht.com', 'venompen.com', 'veryrealemail.com', 'viditag.com',
  'viewcastmedia.com', 'viewcastmedia.net', 'viewcastmedia.org', 'webm4il.info',
  'wegwerfadresse.de', 'wegwerfemail.com', 'wegwerfemail.de', 'wegwerfmail.de',
  'wegwerfmail.net', 'wegwerfmail.org', 'wetrainbayarea.com', 'wetrainbayarea.org',
  'wh4f.org', 'whyspam.me', 'willselfdestruct.com', 'winemaven.info',
  'wronghead.com', 'wuzup.net', 'wuzupmail.net', 'www.e4ward.com',
  'www.gishpuppy.com', 'www.mailinator.com', 'wwwnew.eu', 'xagloo.com',
  'xemaps.com', 'xents.com', 'xmaily.com', 'xoxy.net',
  'yep.it', 'yogamaven.com', 'yopmail.com', 'yopmail.fr',
  'yopmail.net', 'ypmail.webarnak.fr.eu.org', 'yuurok.com', 'zehnminutenmail.de',
  'zippymail.info', 'zoaxe.com', 'zoemail.org',
])

const ROLE_LOCAL_PARTS = new Set<string>([
  'abuse', 'account', 'accounting', 'accounts', 'admin', 'administrator',
  'alerts', 'all', 'billing', 'careers', 'compliance', 'contact',
  'contactus', 'customerservice', 'devnull', 'do-not-reply', 'donotreply',
  'enquiries', 'feedback', 'finance', 'hello', 'help', 'helpdesk',
  'hostmaster', 'hr', 'info', 'information', 'inquiries', 'jobs',
  'legal', 'list', 'mail', 'mailer-daemon', 'marketing', 'media',
  'newsletter', 'no-reply', 'nobody', 'noc', 'noreply', 'notifications',
  'null', 'office', 'ops', 'orders', 'postmaster', 'press',
  'privacy', 'recruiting', 'returns', 'root', 'sales', 'security',
  'service', 'spam', 'support', 'sysadmin', 'system', 'team',
  'test', 'unsubscribe', 'webmaster',
])

const RESERVED_DOMAINS = new Set<string>([
  'example.com', 'example.org', 'example.net', 'example.edu',
  'test.com', 'test.org', 'test.net', 'localhost', 'localhost.localdomain',
  'invalid', 'domain.com', 'email.com', 'none.com',
])

const FREE_PROVIDER_DOMAINS = new Set<string>([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.ca',
  'yahoo.in', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com',
  'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
  'protonmail.com', 'proton.me', 'pm.me', 'gmx.com', 'gmx.net',
  'zoho.com', 'yandex.com', 'yandex.ru', 'mail.com', 'fastmail.com',
  'comcast.net', 'sbcglobal.net', 'att.net', 'verizon.net', 'cox.net',
  'charter.net', 'bellsouth.net', 'earthlink.net', 'rediffmail.com',
])

const LOCAL_PART_REGEX = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i
const DOMAIN_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const TLD_REGEX = /^(?:[a-z]{2,24}|xn--[a-z0-9]{2,59})$/i

export function isStrictValidEmail(email: string): boolean {
  const clean = (email || '').trim()
  if (!clean || clean.length > 254) return false
  const atIdx = clean.indexOf('@')
  if (atIdx <= 0 || atIdx !== clean.lastIndexOf('@')) return false

  const local = clean.slice(0, atIdx)
  const domain = clean.slice(atIdx + 1)
  if (local.length > 64 || domain.length < 3 || domain.length > 253) return false
  if (!LOCAL_PART_REGEX.test(local)) return false

  const labels = domain.split('.')
  if (labels.length < 2) return false
  for (const label of labels) {
    if (!DOMAIN_LABEL_REGEX.test(label)) return false
  }
  const tld = labels[labels.length - 1]
  if (!TLD_REGEX.test(tld)) return false
  return true
}

export function isDisposableDomain(domain: string): boolean {
  const clean = (domain || '').toLowerCase().trim()
  if (!clean) return false
  if (DISPOSABLE_DOMAINS.has(clean)) return true
  const parts = clean.split('.')
  if (parts.length > 2) {
    const root = parts.slice(-2).join('.')
    if (DISPOSABLE_DOMAINS.has(root)) return true
  }
  return false
}

export function isRoleBasedEmail(email: string): boolean {
  const local = (email || '').toLowerCase().trim().split('@')[0] || ''
  if (!local) return false
  const baseLocal = local.split('+')[0]
  return ROLE_LOCAL_PARTS.has(baseLocal)
}

export function isReservedOrSinkholeDomain(domain: string): boolean {
  const clean = (domain || '').toLowerCase().trim()
  if (!clean) return true
  if (RESERVED_DOMAINS.has(clean)) return true
  if (
    clean.endsWith('.invalid') ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.example') ||
    clean.includes('spamtrap') ||
    clean.includes('honeypot')
  ) {
    return true
  }
  return false
}

export function isFreeProviderDomain(domain: string): boolean {
  return FREE_PROVIDER_DOMAINS.has((domain || '').toLowerCase().trim())
}

/**
 * Extracts raw email rows from pasted text (newline, comma, semicolon, tab, or "Name <email>" formats).
 */
export function parseRawEmailInput(raw: string): RawValidationRow[] {
  const tokens = (raw || '')
    .split(/[\r\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean)

  const rows: RawValidationRow[] = []
  for (const token of tokens) {
    const angleMatch = token.match(/<([^>]+)>/)
    if (angleMatch) {
      const namePart = token.slice(0, angleMatch.index).replace(/^["']|["']$/g, '').trim()
      const [firstName, ...rest] = namePart.split(/\s+/).filter(Boolean)
      rows.push({
        email: angleMatch[1].trim().toLowerCase(),
        firstName: firstName || undefined,
        lastName: rest.length > 0 ? rest.join(' ') : undefined,
      })
    } else {
      // Handle tab-separated or bare email tokens
      const tabCols = token.split('\t').map((c) => c.trim().replace(/^["']|["']$/g, ''))
      const bare = token.split(/\s+/)
      if (bare.length > 1 && bare.every(v => v.includes('@'))) {
        for (const email of bare) rows.push({ email: email.toLowerCase() })
        continue
      }
      const emailCol = tabCols.find((c) => c.includes('@')) ?? tabCols[0]
      if (emailCol) {
        rows.push({ email: emailCol.toLowerCase().trim() })
      }
    }
  }
  return rows
}

async function fetchJsonWithRetry(
  fetchFn: typeof fetch,
  url: string,
  payload: unknown,
  signal?: AbortSignal,
  maxRetries = 2
): Promise<any> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      })
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 140)}` : ''}`)
      }
      return await res.json()
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err
      lastErr = err
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
      }
    }
  }
  throw lastErr
}

async function getJson<T>(fetchFn: typeof fetch, url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetchFn(url, { method: 'GET', signal })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`)
  return body as T
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true }
    )
  })
}

interface VerifyJobSummary {
  id: string
  status: 'running' | 'completed' | 'failed' | 'cancelled' | 'submitting' | 'paused'
  total: number
  checked: number
  error: string | null
}

/**
 * Asks the server's mailbox verifier about `emails` (POST /api/leads/verify),
 * waits for any bulk jobs to finish, then asks again so every address comes
 * back with a verdict from the cache. Leaving the page mid-way is safe: the
 * job keeps running at the provider and the next run of the same list picks
 * it up instead of paying again.
 */
export async function verifyMailboxesViaServer(
  emails: string[],
  opts: {
    fetchFn?: typeof fetch
    signal?: AbortSignal
    label?: string
    provider?: string
    retryUnknown?: boolean
    pollIntervalMs?: number
    onProgress?: (checked: number, total: number) => void
  } = {}
): Promise<{ configured: boolean; provider: string | null; checks: Map<string, MailboxCheck>; excluded: Map<string, string>; warnings: string[] }> {
  const { fetchFn = fetch, signal, label, pollIntervalMs = 5000, onProgress } = opts
  const warnings: string[] = []
  const checks = new Map<string, MailboxCheck>()
  const excluded = new Map<string, string>()

  const start = async (lookupOnly = false) => {
    const data = await fetchJsonWithRetry(fetchFn, '/api/leads/verify', {
      emails, label, lookupOnly, provider: opts.provider, confirmPaid: opts.provider === 'zerobounce', retryUnknown: opts.retryUnknown && !lookupOnly,
    }, signal, lookupOnly ? 1 : 0)
    for (const row of data.excluded || []) {
      excluded.set(row.email, row.source)
      checks.delete(row.email)
    }
    for (const c of (data.verdicts || []) as MailboxCheck[]) checks.set(c.email, c)
    for (const e of (data.errors || []) as string[]) warnings.push(`Mailbox check failed for ${e}`)
    return data as { configured: boolean; provider: string | null; jobs: VerifyJobSummary[]; pending: number }
  }

  const first = await start(opts.provider === 'hygiene')
  if (!first.configured) {
    return { configured: false, provider: null, checks, excluded, warnings }
  }

  let jobs = first.jobs || []
  if (jobs.length > 0) {
    const totalInJobs = jobs.reduce((n, j) => n + j.total, 0)
    onProgress?.(jobs.reduce((n, j) => n + j.checked, 0), totalInJobs)
    if (opts.provider === 'smtp-checker') {
      warnings.push('Mailbox checks continue in the queue. Review the list again for newly saved results.')
      return { configured: true, provider: first.provider, checks, excluded, warnings }
    }
    while (jobs.some((j) => j.status === 'running')) {
      await abortableDelay(pollIntervalMs, signal)
      jobs = await Promise.all(
        jobs.map(async (j) => {
          if (j.status !== 'running') return j
          try {
            const data = await getJson<{ job?: VerifyJobSummary }>(
              fetchFn,
              `/api/leads/verify?job=${encodeURIComponent(j.id)}`,
              signal
            )
            return data.job || j
          } catch (err) {
            if ((err as Error)?.name === 'AbortError') throw err
            throw new Error('Progress unavailable. Check the queue for the latest saved state.')
          }
        })
      )
      onProgress?.(jobs.reduce((n, j) => n + j.checked, 0), totalInJobs)
    }
    for (const j of jobs) {
      if (['paused', 'cancelled', 'submitting'].includes(j.status)) warnings.push('Verification ' + j.status + '. See the queue for available actions.')
      if (j.status === 'failed') warnings.push(`A verification batch failed: ${j.error || 'unknown error'}`)
    }
    // Everything finished is now cached; this returns the full set of
    // verdicts without resubmitting what a failed batch left unchecked.
    await start(true)
  }

  return { configured: true, provider: first.provider, checks, excluded, warnings }
}

/** Folds a mailbox verdict into a record checked so far by syntax/MX/suppression. */
export function evidenceLabel(record: ValidatedEmailRecord) {
  if (record.status === 'suppressed' || record.status === 'duplicate') return 'Excluded'
  if (record.status === 'role-account' || record.status === 'risky' || record.status === 'likely-typo') return 'Risky'
  if (record.mailboxVerified && record.status === 'deliverable') return 'Confirmed'
  if (record.status === 'unverified') {
    return record.route === 'mx' && !record.reason.startsWith('Suppression check incomplete') ? 'Domain only' : 'Inconclusive'
  }
  if (record.status === 'disposable' || record.status === 'reserved') return 'Excluded'
  return 'Invalid'
}

export function applyMailboxCheck(rec: ValidatedEmailRecord, check: MailboxCheck): void {
  rec.evidence = check.provider + ' · ' + check.checkedAt.slice(0, 10)
  rec.mailboxVerified = check.verdict === 'deliverable'
  rec.isDisposable = rec.isDisposable || check.isDisposable
  rec.isRoleAccount = rec.isRoleAccount || check.isRoleAccount
  switch (check.verdict) {
    case 'deliverable':
      rec.status = rec.isRoleAccount ? 'role-account' : 'deliverable'
      rec.score = rec.isRoleAccount ? 70 : 100
      rec.reason = rec.isRoleAccount ? `${check.reason}; role-based group inbox` : check.reason
      break
    case 'undeliverable':
      rec.status = check.isDisposable ? 'disposable' : 'undeliverable'
      rec.score = 0
      rec.reason = check.reason
      break
    case 'risky':
      rec.status = 'risky'
      rec.score = 50
      rec.reason = check.reason
      break
    default:
      rec.status = 'unverified'
      rec.score = 40
      rec.reason = check.reason
  }
}

/**
 * High-throughput, 100k-capable email validation pipeline:
 * 1. Local pass (syntax, exact dedup, disposable, reserved/sinkhole, typo-domain, role-account)
 * 2. Domain-deduplicated DNS MX + RFC 7505 Null MX verification (500 unique domains/batch, concurrent)
 * 3. Chunked suppression-list check (5,000 emails/batch)
 * 4. Mailbox existence via the server's verifier (bulk jobs, cached per address)
 * Only step 4 can make an address "deliverable".
 */
export async function runBulkEmailValidation(
  rows: RawValidationRow[],
  options: BulkValidationOptions = {}
): Promise<BulkValidationSummary> {
  const startedAt = Date.now()
  const {
    suppressionDomain = 'gateways.global',
    domainBatchSize = 500,
    suppressionBatchSize = 5000,
    domainConcurrency = 2,
    verifyMailboxes = true,
    label,
    pollIntervalMs,
    signal,
    onProgress,
    fetchFn = fetch,
  } = options

  const warnings: string[] = []
  const seen = new Set<string>()
  const records: ValidatedEmailRecord[] = new Array(rows.length)

  const emit = (
    phase: BulkValidationProgress['phase'],
    label: string,
    completed: number,
    total: number
  ) => {
    if (!onProgress) return
    const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000)
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 100
    const rate = completed > 0 ? Math.round(completed / elapsedSec) : null
    const eta = rate && rate > 0 && completed < total ? Math.ceil((total - completed) / rate) : null
    onProgress({ phase, label, completed, total, percent: pct, emailsPerSec: rate, etaSeconds: eta })
  }

  emit('local-checks', 'Running RFC 5322 syntax, dedup, disposable & typo checks...', 0, rows.length)

  // Indices that survive local rejection and need server DNS + suppression verification
  const dnsCandidateIndices: number[] = []
  const typoCache = new Map<string, ReturnType<typeof checkTypoDomain>>()
  const uniqueDomainsSet = new Set<string>()

  for (let i = 0; i < rows.length; i++) {
    // Refresh only the original contact fields. Never reuse prior verdict flags.
    const { email, firstName, lastName, company, phone } = rows[i]
    const row = { email, firstName, lastName, company, phone }
    const cleanEmail = (row.email || '').trim().toLowerCase()
    const domain = cleanEmail.includes('@') ? cleanEmail.split('@')[1] : ''
    const free = isFreeProviderDomain(domain)
    const role = isRoleBasedEmail(cleanEmail)
    const disposable = isDisposableDomain(domain)

    if (!isStrictValidEmail(cleanEmail)) {
      records[i] = {
        ...row,
        id: `val-${i}`,
        email: cleanEmail,
        domain,
        status: 'invalid-syntax',
        score: 0,
        reason: 'Malformed RFC 5322 email syntax',
        isFreeProvider: false,
        isRoleAccount: false,
        isDisposable: false,
      }
      continue
    }

    if (seen.has(cleanEmail)) {
      records[i] = {
        ...row,
        id: `val-${i}`,
        email: cleanEmail,
        domain,
        status: 'duplicate',
        score: 0,
        reason: 'Duplicate address in uploaded list',
        isFreeProvider: free,
        isRoleAccount: role,
        isDisposable: disposable,
      }
      continue
    }
    seen.add(cleanEmail)

    if (isReservedOrSinkholeDomain(domain)) {
      records[i] = {
        ...row,
        id: `val-${i}`,
        email: cleanEmail,
        domain,
        status: 'reserved',
        score: 0,
        reason: 'Reserved, test, or spamtrap sinkhole domain',
        isFreeProvider: false,
        isRoleAccount: role,
        isDisposable: false,
      }
      continue
    }

    if (disposable) {
      records[i] = {
        ...row,
        id: `val-${i}`,
        email: cleanEmail,
        domain,
        status: 'disposable',
        score: 5,
        reason: 'Disposable / temporary burner mailbox provider',
        isFreeProvider: false,
        isRoleAccount: role,
        isDisposable: true,
      }
      continue
    }

    let typo = typoCache.get(domain)
    if (!typo) {
      typo = checkTypoDomain(domain)
      typoCache.set(domain, typo)
    }
    if (typo.isTypo) {
      records[i] = {
        ...row,
        id: `val-${i}`,
        email: cleanEmail,
        domain,
        status: 'likely-typo',
        score: 15,
        reason: `Likely domain typo (did you mean ${typo.typoOf}?)`,
        typoOf: typo.typoOf,
        isFreeProvider: false,
        isRoleAccount: role,
        isDisposable: false,
      }
      continue
    }

    // Passes local hard checks. Syntax + MX say nothing about whether the
    // mailbox exists, so this stays 'unverified' until the mailbox pass.
    records[i] = {
      ...row,
      id: `val-${i}`,
      email: cleanEmail,
      domain,
      status: role ? 'role-account' : 'unverified',
      score: role ? 40 : 50,
      reason: role
        ? 'Role-based group inbox; mailbox not checked yet'
        : 'Valid syntax and mail server; mailbox not checked yet',
      isFreeProvider: free,
      isRoleAccount: role,
      isDisposable: false,
    }
    dnsCandidateIndices.push(i)
    uniqueDomainsSet.add(domain)
  }

  // Pass 2: Domain-deduplicated DNS MX + RFC 7505 Null MX verification
  const uniqueDomains = Array.from(uniqueDomainsSet)
  const domainStatusMap = new Map<string, { mailHost?: string; route?: string; disposable?: boolean; mailServerStatus: 'ok' | 'no-mail-server'; isTypoDomain: boolean; typoOf?: string }>()

  if (uniqueDomains.length > 0) {
    const domainChunks: string[][] = []
    for (let i = 0; i < uniqueDomains.length; i += domainBatchSize) {
      domainChunks.push(uniqueDomains.slice(i, i + domainBatchSize))
    }

    let domainsDone = 0
    emit('dns-mx', `Checking DNS MX & Null MX for ${uniqueDomains.length.toLocaleString()} unique domains...`, 0, uniqueDomains.length)

    let nextChunkIdx = 0
    const worker = async () => {
      while (nextChunkIdx < domainChunks.length) {
        const chunkIdx = nextChunkIdx++
        const chunk = domainChunks[chunkIdx]
        try {
          const data = await fetchJsonWithRetry(
            fetchFn,
            '/api/leads/preflight',
            { domains: chunk, emails: [], verifyMailboxes: false },
            signal
          )
          for (const r of data.results || []) {
            domainStatusMap.set(String(r.domain).toLowerCase(), {
              mailServerStatus: r.mailServerStatus, route: r.route, mailHost: r.mailHost, disposable: r.disposable,
              isTypoDomain: Boolean(r.isTypoDomain),
              typoOf: r.typoOf,
            })
          }
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') throw err
          warnings.push(`DNS batch ${chunkIdx + 1}/${domainChunks.length} failed (${err instanceof Error ? err.message : 'network error'}); domains left unverified.`)
        }
        domainsDone += chunk.length
        emit(
          'dns-mx',
          `Verified ${domainsDone.toLocaleString()} / ${uniqueDomains.length.toLocaleString()} unique domains...`,
          domainsDone,
          uniqueDomains.length
        )
      }
    }

    await Promise.all(Array.from({ length: Math.min(domainConcurrency, domainChunks.length) }, () => worker()))
  }

  // Apply DNS MX results & collect remaining emails for suppression check
  const suppressionCandidateIndices: number[] = []
  for (const idx of dnsCandidateIndices) {
    const rec = records[idx]
    const domResult = domainStatusMap.get(rec.domain)
    rec.mailHost = domResult?.mailHost
    rec.route = domResult?.route
    if (domResult?.disposable) {
      rec.status = 'disposable'
      rec.isDisposable = true
      rec.reason = 'Disposable domain list match'
      rec.score = 5
      continue
    }
    if (domResult?.route === 'unknown' || !domResult || !['ok', 'no-mail-server'].includes(domResult.mailServerStatus)) {
      rec.status = 'unverified'
      rec.reason = 'DNS check incomplete. Retry this address.'
      continue
    }
    if (domResult?.mailServerStatus === 'no-mail-server') {
      rec.status = 'no-mail-server'
      rec.score = 0
      rec.reason = 'Domain has no MX / A mail server or publishes RFC 7505 Null MX'
      continue
    }
    if (domResult?.isTypoDomain) {
      rec.status = 'likely-typo'
      rec.score = 15
      rec.typoOf = domResult.typoOf
      rec.reason = `Likely domain typo (did you mean ${domResult.typoOf}?)`
      continue
    }
    if (options.provider === 'hygiene') {
      rec.reason = domResult.route === 'fallback' ? 'Address record only. Mailbox unconfirmed.' : 'Domain accepts mail routing. Mailbox unconfirmed.'
    }
    suppressionCandidateIndices.push(idx)
  }

  // Pass 3: Chunked Suppression List Cross-Check (5,000 emails/request)
  const suppressedMap = new Map<string, string>()
  const uncertain = new Set<number>()
  if (suppressionCandidateIndices.length > 0) {
    let checked = 0
    const totalToCheck = suppressionCandidateIndices.length
    emit('suppression', `Cross-checking ${totalToCheck.toLocaleString()} emails against suppression list...`, 0, totalToCheck)

    for (let i = 0; i < totalToCheck; i += suppressionBatchSize) {
      const sliceIndices = suppressionCandidateIndices.slice(i, i + suppressionBatchSize)
      const batchEmails = sliceIndices.map((idx) => records[idx].email)
      try {
        const data = await fetchJsonWithRetry(
          fetchFn,
          '/api/campaigns/suppression-check',
          { domain: suppressionDomain, emails: batchEmails },
          signal
        )
        if (!Array.isArray(data.suppressed)) throw new Error('Missing suppression results')
        for (const s of data.suppressed) {
          suppressedMap.set(String(s.email).toLowerCase(), s.reason || 'suppressed')
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') throw err
        for (const idx of sliceIndices) {
          uncertain.add(idx)
          records[idx].status = 'unverified'
          records[idx].reason = 'Suppression check incomplete. Retry before verifying.'
        }
        warnings.push(`Suppression check batch failed (${err instanceof Error ? err.message : 'network error'}).`)
      }
      checked += sliceIndices.length
      emit('suppression', `Checked ${checked.toLocaleString()} / ${totalToCheck.toLocaleString()} against suppression list...`, checked, totalToCheck)
    }
  }

  for (const idx of suppressionCandidateIndices) {
    const rec = records[idx]
    const supReason = suppressedMap.get(rec.email)
    if (supReason) {
      rec.status = 'suppressed'
      rec.score = 0
      rec.reason = `On suppression list (${supReason})`
    }
  }

  // Pass 4: does the mailbox exist? (server-side provider, cached per address)
  // Before 2026-12 this was an optional Reacher probe that read a `status`
  // field the API never returned, so it changed nothing, and everything
  // that passed syntax + MX was reported as "deliverable".
  const mailboxVerification: BulkValidationSummary['mailboxVerification'] = {
    configured: false,
    provider: null,
    checked: 0,
  }
  const mailboxIndices = suppressionCandidateIndices.filter(
    (idx) => !uncertain.has(idx) && (records[idx].status === 'unverified' || records[idx].status === 'role-account')
  )
  if (verifyMailboxes && mailboxIndices.length > 0) {
    const total = mailboxIndices.length
    emit('mailbox', options.provider === 'hygiene' ? 'Looking up saved mailbox verdicts…' : `Checking ${total.toLocaleString()} mailboxes with the verifier...`, 0, total)
    try {
      const outcome = await verifyMailboxesViaServer(
        mailboxIndices.map((idx) => records[idx].email),
        {
          fetchFn,
          signal,
          label,
          provider: options.provider,
          retryUnknown: options.retryUnknown,
          pollIntervalMs,
          onProgress: (done, inJobs) =>
            emit(
              'mailbox',
              `Verifier checked ${done.toLocaleString()} / ${inJobs.toLocaleString()} mailboxes (safe to leave; re-run this list later to collect results)...`,
              done,
              inJobs
            ),
        }
      )
      mailboxVerification.configured = outcome.configured
      mailboxVerification.provider = outcome.provider
      warnings.push(...outcome.warnings)
      for (const idx of mailboxIndices) {
        const record = records[idx]
        const source = outcome.excluded.get(record.email)
        if (source) {
          record.status = source === 'lead' ? 'unverified' : 'suppressed'
          record.evidence = 'History · ' + source
          record.reason = source === 'lead' ? 'Existing lead without a fresh verdict. Skipped.' : 'Excluded by ' + source + ' history.'
          continue
        }
        const check = outcome.checks.get(record.email)
        if (!check) continue
        applyMailboxCheck(records[idx], check)
        mailboxVerification.checked++
      }
      if (options.provider === 'hygiene') {
        warnings.push('All-domain review used saved verdicts only. No new mailbox checks were submitted.')
      } else if (!outcome.configured) {
        warnings.push(
          'No mailbox verifier is configured. Only fresh cached results are available.'
        )
      }
      if (outcome.excluded.size) warnings.push(outcome.excluded.size.toLocaleString() + ' existing leads, prior replies or suppressions were excluded before checking.')
      if (mailboxVerification.checked + outcome.excluded.size < total) {
        warnings.push(
          `${(total - mailboxVerification.checked - outcome.excluded.size).toLocaleString()} addresses have no mailbox verdict yet and stay "unverified".`
        )
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err
      warnings.push(
        `Mailbox verification failed (${err instanceof Error ? err.message : 'network error'}); those addresses stay "unverified".`
      )
    }
  }

  emit('complete', 'Validation complete', rows.length, rows.length)
  return summarizeValidation(records, mailboxVerification, warnings, uniqueDomains.length, Date.now() - startedAt)
}

export function summarizeValidation(
  records: ValidatedEmailRecord[],
  mailboxVerification: BulkValidationSummary['mailboxVerification'],
  warnings: string[],
  uniqueDomainsChecked: number,
  durationMs: number,
): BulkValidationSummary {
  const counts: ValidationCounts = {
    total: records.length,
    deliverable: 0,
    unverified: 0,
    undeliverable: 0,
    roleAccount: 0,
    disposable: 0,
    likelyTypo: 0,
    noMailServer: 0,
    suppressed: 0,
    reserved: 0,
    invalidSyntax: 0,
    duplicate: 0,
    risky: 0,
    freeProvider: 0,
    businessDomain: 0,
  }

  for (const rec of records) {
    if (rec.status === 'deliverable') counts.deliverable++
    else if (rec.status === 'unverified') counts.unverified++
    else if (rec.status === 'undeliverable') counts.undeliverable++
    else if (rec.status === 'role-account') counts.roleAccount++
    else if (rec.status === 'disposable') counts.disposable++
    else if (rec.status === 'likely-typo') counts.likelyTypo++
    else if (rec.status === 'no-mail-server') counts.noMailServer++
    else if (rec.status === 'suppressed') counts.suppressed++
    else if (rec.status === 'reserved') counts.reserved++
    else if (rec.status === 'invalid-syntax') counts.invalidSyntax++
    else if (rec.status === 'duplicate') counts.duplicate++
    else if (rec.status === 'risky') counts.risky++

    if (rec.status === 'deliverable' || rec.status === 'role-account' || rec.status === 'risky' || rec.status === 'unverified') {
      if (rec.isFreeProvider) counts.freeProvider++
      else counts.businessDomain++
    }
  }

  const hygieneScore = counts.total > 0 ? Math.round((counts.deliverable / counts.total) * 100) : 0
  let hygieneGrade: BulkValidationSummary['hygieneGrade'] = 'A'
  if (hygieneScore < 60) hygieneGrade = 'F'
  else if (hygieneScore < 75) hygieneGrade = 'D'
  else if (hygieneScore < 85) hygieneGrade = 'C'
  else if (hygieneScore < 93) hygieneGrade = 'B'

  return {
    records,
    counts,
    uniqueDomainsChecked,
    durationMs,
    hygieneScore: counts.unverified || !mailboxVerification.checked ? null : hygieneScore,
    hygieneGrade: counts.unverified || !mailboxVerification.checked ? null : hygieneGrade,
    warnings,
    mailboxVerification,
  }
}

/**
 * Generates a fast, RFC 4180 CSV string for clean deliverable leads (instant even at 100k rows).
 */
export function buildCleanCsv(records: ValidatedEmailRecord[], includeRoleAccounts = false): string {
  const allowed = new Set<ValidationStatus>(includeRoleAccounts ? ['deliverable', 'role-account'] : ['deliverable'])
  const escapeCsv = (val?: string) => {
    const s = val ?? ''
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = ['email,first_name,last_name,company,phone,status,score']
  for (const r of records) {
    if (!allowed.has(r.status) || (r.status === 'role-account' && !r.mailboxVerified)) continue
    lines.push(
      [
        escapeCsv(r.email),
        escapeCsv(r.firstName),
        escapeCsv(r.lastName),
        escapeCsv(r.company),
        escapeCsv(r.phone),
        r.status,
        String(r.score),
      ].join(',')
    )
  }
  return lines.join('\r\n')
}

/**
 * Exports a multi-sheet audited Excel workbook (.xlsx) with Summary, Clean, Risky/Role, and Rejected tabs.
 */
export function downloadAuditedWorkbook(summary: BulkValidationSummary, filenamePrefix = 'validated-leads'): void {
  const wb = XLSX.utils.book_new()

  const summaryRows = [
    { Metric: 'Total Rows Processed', Count: summary.counts.total },
    { Metric: 'Verified Deliverable (mailbox confirmed)', Count: summary.counts.deliverable },
    { Metric: 'Unverified (mailbox not confirmed)', Count: summary.counts.unverified },
    { Metric: 'Undeliverable (mailbox dead / disabled)', Count: summary.counts.undeliverable },
    { Metric: 'Role-Based Accounts (Risky)', Count: summary.counts.roleAccount },
    { Metric: 'Catch-All / Risky', Count: summary.counts.risky },
    { Metric: 'No Mail Server / Null MX', Count: summary.counts.noMailServer },
    { Metric: 'Disposable / Burner Domains', Count: summary.counts.disposable },
    { Metric: 'Likely Typo Domains', Count: summary.counts.likelyTypo },
    { Metric: 'Suppressed (Opt-out / Bounced)', Count: summary.counts.suppressed },
    { Metric: 'Reserved / Spamtrap Domains', Count: summary.counts.reserved },
    { Metric: 'Invalid Syntax', Count: summary.counts.invalidSyntax },
    { Metric: 'Exact Duplicates Removed', Count: summary.counts.duplicate },
    { Metric: 'Unique Domains Verified', Count: summary.uniqueDomainsChecked },
    { Metric: 'List Hygiene Score', Count: summary.hygieneScore === null ? 'Incomplete' : `${summary.hygieneScore}% (Grade ${summary.hygieneGrade})` },
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary')

  const toRow = (r: ValidatedEmailRecord) => ({
    Email: r.email,
    'First Name': r.firstName || '',
    'Last Name': r.lastName || '',
    Company: r.company || '',
    Phone: r.phone || '',
    Status: r.status,
    Evidence: evidenceLabel(r),
    Provider: r.mailHost || '',
    Source: r.evidence || '',
    Score: r.score,
    Reason: r.reason,
    'Suggested Domain': r.typoOf || '',
  })

  const clean = summary.records.filter((r) => r.status === 'deliverable').map(toRow)
  const unverified = summary.records.filter((r) => r.status === 'unverified').map(toRow)
  const risky = summary.records.filter((r) => r.status === 'role-account' || r.status === 'risky').map(toRow)
  const rejected = summary.records
    .filter((r) => !['deliverable', 'unverified', 'role-account', 'risky'].includes(r.status))
    .map(toRow)

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clean.length > 0 ? clean : [{ Email: '' }]), 'Verified Deliverable')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(unverified.length > 0 ? unverified : [{ Email: '' }]), 'Unverified')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(risky.length > 0 ? risky : [{ Email: '' }]), 'Role & Risky')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rejected.length > 0 ? rejected : [{ Email: '' }]), 'Rejected')

  const stamp = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `${filenamePrefix}-${stamp}.xlsx`)
}
