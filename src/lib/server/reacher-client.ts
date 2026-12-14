import 'server-only'

export type ReacherReachability = 'safe' | 'risky' | 'invalid' | 'unknown'

export interface ReacherVerificationResult {
  email: string
  reachability: ReacherReachability
  isDeliverable: boolean
  isCatchAll: boolean
  isDisposable: boolean
  isRoleAccount: boolean
  bounceReason: string
}

export interface ReacherCheckResponse {
  input: string
  is_reachable: 'safe' | 'risky' | 'invalid' | 'unknown'
  misc?: {
    is_disposable?: boolean
    is_role_account?: boolean
  }
  mx?: {
    accepts_mail?: boolean
    records?: string[]
  }
  smtp?: {
    can_connect_smtp?: boolean
    has_full_inbox?: boolean
    is_catch_all?: boolean
    is_deliverable?: boolean
    is_disabled?: boolean
  }
  syntax?: {
    address?: string
    domain?: string
    is_valid_syntax?: boolean
    username?: string
  }
}

const DEFAULT_TIMEOUT_MS = 6000
const DEFAULT_CONCURRENCY = 10

export async function checkEmailWithReacher(
  email: string,
  reacherUrl = process.env.REACHER_API_URL || 'http://127.0.0.1:8085',
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ReacherVerificationResult> {
  const normalizedEmail = (email || '').toLowerCase().trim()
  if (!normalizedEmail) {
    return {
      email: '',
      reachability: 'invalid',
      isDeliverable: false,
      isCatchAll: false,
      isDisposable: false,
      isRoleAccount: false,
      bounceReason: 'Empty email address',
    }
  }

  const base = reacherUrl.replace(/\/+$/, '')
  const endpoint = base.endsWith('/v0/check_email') || base.endsWith('/v0/check')
    ? base
    : base + '/v0/check_email'

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to_email: normalizedEmail }),
      signal: AbortSignal.timeout(timeoutMs),
    })

    if (!res.ok) {
      return {
        email: normalizedEmail,
        reachability: 'unknown',
        isDeliverable: false,
        isCatchAll: false,
        isDisposable: false,
        isRoleAccount: false,
        bounceReason: `Verifier returned status ${res.status}`,
      }
    }

    const data: ReacherCheckResponse = await res.json()
    const isCatchAll = !!data.smtp?.is_catch_all
    const isDisposable = !!data.misc?.is_disposable
    const isRoleAccount = !!data.misc?.is_role_account
    const reachability = data.is_reachable || 'unknown'

    let bounceReason = 'Unknown status'
    let isDeliverable = false

    if (reachability === 'safe') {
      isDeliverable = true
      bounceReason = 'Mailbox confirmed'
    } else if (reachability === 'risky') {
      isDeliverable = false
      if (isCatchAll) {
        bounceReason = 'Catch-all domain'
      } else if (isRoleAccount) {
        bounceReason = 'Role-based account'
      } else {
        bounceReason = 'Risky deliverability'
      }
    } else if (reachability === 'invalid') {
      isDeliverable = false
      if (data.syntax && !data.syntax.is_valid_syntax) {
        bounceReason = 'Invalid syntax'
      } else if (isDisposable) {
        bounceReason = 'Disposable email provider'
      } else if (data.mx && !data.mx.accepts_mail) {
        bounceReason = 'No mail server (MX)'
      } else if (data.smtp && !data.smtp.is_deliverable) {
        bounceReason = 'Mailbox does not exist (550)'
      } else {
        bounceReason = 'Invalid or non-existent address'
      }
    } else {
      isDeliverable = false
      bounceReason = 'Connection timed out or blocked'
    }

    return {
      email: normalizedEmail,
      reachability,
      isDeliverable,
      isCatchAll,
      isDisposable,
      isRoleAccount,
      bounceReason,
    }
  } catch (_err) {
    return {
      email: normalizedEmail,
      reachability: 'unknown',
      isDeliverable: false,
      isCatchAll: false,
      isDisposable: false,
      isRoleAccount: false,
      bounceReason: 'Connection timed out or blocked',
    }
  }
}

export async function batchVerifyWithReacher(
  emails: string[],
  reacherUrl = process.env.REACHER_API_URL || 'http://127.0.0.1:8085',
  concurrency = DEFAULT_CONCURRENCY
): Promise<ReacherVerificationResult[]> {
  const results: ReacherVerificationResult[] = []

  for (let i = 0; i < emails.length; i += concurrency) {
    const chunk = emails.slice(i, i + concurrency)
    const chunkResults = await Promise.all(
      chunk.map((email) => checkEmailWithReacher(email, reacherUrl))
    )
    results.push(...chunkResults)
  }

  return results
}
