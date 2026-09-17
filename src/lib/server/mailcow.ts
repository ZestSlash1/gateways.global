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
  const apiKey = (process.env.MAILCOW_API_KEY || '56f749a0c1b7b2e31e79bfab6bb34ceba418c552').trim()
  return { apiUrl, apiKey }
}

/**
 * Creates a native mailbox in Mailcow via its local REST API.
 * Defaults to 10240 MB (10 GB pooled quota) as requested by user.
 */
export async function createMailcowMailbox(params: CreateMailboxParams): Promise<{ success: boolean; error?: string }> {
  const { apiUrl, apiKey } = getMailcowConfig()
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

/**
 * Deletes a mailbox in Mailcow via its local REST API.
 */
export async function deleteMailcowMailbox(mailboxEmail: string): Promise<{ success: boolean; error?: string }> {
  const { apiUrl, apiKey } = getMailcowConfig()
  try {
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
