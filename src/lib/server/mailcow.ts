import 'server-only'

export interface CreateMailboxParams {
  domain: string
  localPart: string
  name?: string
  password: string
  quotaMb?: number
}

export interface MailcowResponseItem {
  type: 'success' | 'danger' | 'warning' | 'error'
  msg: string | string[]
  log?: unknown[]
}

function getMailcowConfig() {
  const apiUrl = (process.env.MAILCOW_API_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '')
  // No built-in fallback: a key used to be hardcoded here (it is in git
  // history -- rotate it). Missing config is an error, not a default.
  const apiKey = (process.env.MAILCOW_API_KEY || '').trim()
  if (!apiKey) throw new Error('MAILCOW_API_KEY is not set')
  return { apiUrl, apiKey }
}

/**
 * Creates a native mailbox in Mailcow via its local REST API.
 * Defaults to 10240 MB (10 GB pooled quota) as requested by user.
 */
export async function createMailcowMailbox(params: CreateMailboxParams): Promise<{ success: boolean; error?: string }> {
  const quota = params.quotaMb ?? 10240

  const payload = {
    domain: params.domain.toLowerCase().trim(),
    local_part: params.localPart.toLowerCase().trim(),
    name: params.name?.trim() || params.localPart.trim(),
    password: params.password,
    password2: params.password,
    quota, // 10 GB
    active: '1',
  }

  try {
    const { apiUrl, apiKey } = getMailcowConfig()
    const res = await fetch(`${apiUrl}/api/v1/add/mailbox`, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Mailcow HTTP ${res.status}: ${text}` }
    }

    const json = (await res.json()) as MailcowResponseItem[]
    if (Array.isArray(json)) {
      const danger = json.find((item) => item.type === 'danger' || item.type === 'error')
      if (danger) {
        const msg = Array.isArray(danger.msg) ? danger.msg.join(' ') : String(danger.msg)
        return { success: false, error: `Mailcow error: ${msg}` }
      }
      return { success: true }
    }

    return { success: true }
  } catch (err) {
    console.error('[mailcow] Failed to create mailbox:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Failed to connect to Mailcow API' }
  }
}

async function mailcowGet<T>(path: string): Promise<T> {
  const { apiUrl, apiKey } = getMailcowConfig()
  const res = await fetch(`${apiUrl}/api/v1/get/${path}`, {
    headers: { 'X-API-Key': apiKey },
    signal: AbortSignal.timeout(5000),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Mailcow HTTP ${res.status} for get/${path}`)
  return (await res.json()) as T
}

async function mailcowPost(path: string, payload: unknown): Promise<{ success: boolean; error?: string }> {
  try {
    const { apiUrl, apiKey } = getMailcowConfig()
    const res = await fetch(`${apiUrl}/api/v1/${path}`, {
      method: 'POST',
      headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return { success: false, error: `Mailcow HTTP ${res.status}: ${await res.text()}` }
    const json = (await res.json()) as MailcowResponseItem[]
    const danger = Array.isArray(json) ? json.find((i) => i.type === 'danger' || i.type === 'error') : undefined
    if (danger) {
      return { success: false, error: `Mailcow error: ${Array.isArray(danger.msg) ? danger.msg.join(' ') : String(danger.msg)}` }
    }
    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to connect to Mailcow API' }
  }
}

/** Domains configured on the mail server. Throws when mailcow can't be reached. */
export async function listMailcowDomains(): Promise<Array<{ domain: string; active: boolean }>> {
  const rows = await mailcowGet<Array<{ domain_name?: string; active?: number | string }>>('domain/all')
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => typeof r.domain_name === 'string' && r.domain_name)
    .map((r) => ({ domain: r.domain_name!.toLowerCase(), active: String(r.active) === '1' }))
}

export interface MailcowDkimKey {
  selector: string
  /** The full TXT value mailcow expects at <selector>._domainkey.<domain>. */
  txt: string
  bits: number | null
}

/** The DKIM key mailcow signs this domain's mail with, or null if it has none. Throws when unreachable. */
export async function getMailcowDkim(domain: string): Promise<MailcowDkimKey | null> {
  const row = await mailcowGet<{ dkim_selector?: string; dkim_txt?: string; length?: string | number }>(
    `dkim/${encodeURIComponent(domain.toLowerCase().trim())}`
  )
  if (!row || !row.dkim_txt || !row.dkim_selector) return null
  const bits = Number(row.length)
  return { selector: row.dkim_selector, txt: row.dkim_txt, bits: Number.isFinite(bits) && bits > 0 ? bits : null }
}

/**
 * Adds a sending domain to mailcow and generates its 2048-bit DKIM key
 * (selector "dkim", the same setup as the existing sending domains).
 * Idempotent: an existing domain or key is left as is.
 */
export async function addMailcowSendingDomain(domain: string): Promise<{ success: boolean; error?: string }> {
  const clean = domain.toLowerCase().trim()
  const existing = await listMailcowDomains()
  if (!existing.some((d) => d.domain === clean)) {
    const added = await mailcowPost('add/domain', {
      domain: clean,
      description: 'Sending domain',
      aliases: '50',
      mailboxes: '20',
      defquota: '10240',
      maxquota: '10240',
      quota: '204800',
      active: '1',
      backupmx: '0',
      relay_all_recipients: '0',
      restart_sogo: '10',
    })
    if (!added.success) return added
  }
  if (!(await getMailcowDkim(clean))) {
    const dkim = await mailcowPost('add/dkim', { domains: clean, dkim_selector: 'dkim', key_size: '2048' })
    if (!dkim.success) return dkim
  }
  // DMARC reports and abuse complaints go to postmaster@/abuse@ -- forward
  // them to the monitored inbox like the other sending domains do. An alias
  // that already exists comes back as an error, which is fine to ignore.
  const forwardTo = process.env.POSTMASTER_FORWARD_TO?.trim() || 'dispatch@gateways.global'
  for (const local of ['postmaster', 'abuse']) {
    await mailcowPost('add/alias', { address: `${local}@${clean}`, goto: forwardTo, active: '1' })
  }
  return { success: true }
}

/**
 * Deletes a mailbox in Mailcow via its local REST API.
 */
export async function deleteMailcowMailbox(mailboxEmail: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { apiUrl, apiKey } = getMailcowConfig()
    const res = await fetch(`${apiUrl}/api/v1/delete/mailbox`, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([mailboxEmail.toLowerCase().trim()]),
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Mailcow HTTP ${res.status}: ${text}` }
    }

    return { success: true }
  } catch (err) {
    console.error('[mailcow] Failed to delete mailbox:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Failed to connect to Mailcow API' }
  }
}
