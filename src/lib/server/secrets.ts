import 'server-only'

/**
 * Server-only secrets boundary.
 *
 * This module guarantees that private server credentials (database service role keys,
 * email service credentials, API tokens) are strictly isolated to the server runtime
 * and never leaked to the client bundle.
 */

// ============================================================================
// 1. Listmonk Configuration & Secrets
// ============================================================================

export interface ListmonkServerConfig {
  apiUrl: string
  apiToken?: string
  apiUser?: string
  apiPassword?: string
  authHeader?: string
}

/**
 * Retrieves the Listmonk server configuration from environment variables.
 * Throws a descriptive error if LISTMONK_API_URL is missing, or if no valid authentication
 * (LISTMONK_API_TOKEN or LISTMONK_API_USER + LISTMONK_API_PASSWORD) is present.
 */
export function getListmonkConfig(): ListmonkServerConfig {
  const apiUrl = (process.env.LISTMONK_API_URL || process.env.NEXT_PUBLIC_LISTMONK_API_URL)?.trim()
  if (!apiUrl) {
    throw new Error('[secrets] Missing required server environment variable: LISTMONK_API_URL')
  }

  const apiToken = (process.env.LISTMONK_API_TOKEN || process.env.LISTMONK_TOKEN)?.trim()
  const apiUser = (process.env.LISTMONK_API_USER || process.env.LISTMONK_USER)?.trim()
  const apiPassword = (process.env.LISTMONK_API_PASSWORD || process.env.LISTMONK_PASSWORD)?.trim()

  let authHeader: string | undefined

  if (apiUser && apiPassword) {
    const creds = Buffer.from(`${apiUser}:${apiPassword}`).toString('base64')
    authHeader = `Basic ${creds}`
  } else if (apiToken) {
    if (
      apiToken.startsWith('Basic ') ||
      apiToken.startsWith('token ') ||
      apiToken.startsWith('Bearer ')
    ) {
      authHeader = apiToken
    } else if (apiToken.includes(':')) {
      const creds = Buffer.from(apiToken).toString('base64')
      authHeader = `Basic ${creds}`
    } else {
      authHeader = `token ${apiToken}`
    }
  }

  if (!authHeader) {
    throw new Error(
      '[secrets] Missing Listmonk authentication credentials: Provide LISTMONK_API_TOKEN or both LISTMONK_API_USER and LISTMONK_API_PASSWORD'
    )
  }

  return {
    apiUrl: apiUrl.replace(/\/+$/, ''),
    apiToken,
    apiUser,
    apiPassword,
    authHeader,
  }
}

/**
 * Retrieves the Listmonk API token or derived authorization header.
 * Throws a descriptive error if no valid Listmonk credentials are found in process.env.
 */
export function getListmonkApiToken(): string {
  const token = (process.env.LISTMONK_API_TOKEN || process.env.LISTMONK_TOKEN)?.trim()
  if (token) {
    return token
  }

  const user = (process.env.LISTMONK_API_USER || process.env.LISTMONK_USER)?.trim()
  const pass = (process.env.LISTMONK_API_PASSWORD || process.env.LISTMONK_PASSWORD)?.trim()
  if (user && pass) {
    return Buffer.from(`${user}:${pass}`).toString('base64')
  }

  throw new Error(
    '[secrets] Missing required server secret: LISTMONK_API_TOKEN (or LISTMONK_API_USER & LISTMONK_API_PASSWORD)'
  )
}

// ============================================================================
// 2. Supabase Server Configuration & Secrets
// ============================================================================

export interface SupabaseServerConfig {
  url: string
  serviceRoleKey: string
  anonKey?: string
}

/**
 * Retrieves the Supabase service role key for administrative/server-side operations.
 * Throws a descriptive error if SUPABASE_SERVICE_ROLE_KEY is not defined.
 */
export function getSupabaseServiceRoleKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!key) {
    throw new Error('[secrets] Missing required server environment variable: SUPABASE_SERVICE_ROLE_KEY')
  }
  return key
}

/**
 * Retrieves the Supabase server configuration including URL and service role key.
 * Throws a descriptive error if SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY is missing.
 */
export function getSupabaseConfig(): SupabaseServerConfig {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim()
  if (!url) {
    throw new Error(
      '[secrets] Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL'
    )
  }

  const serviceRoleKey = getSupabaseServiceRoleKey()
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY)?.trim()

  return {
    url,
    serviceRoleKey,
    anonKey,
  }
}

// ============================================================================
// 3. AWS SES Outbound Dispatch Credentials
// ============================================================================

export interface SesCredentials {
  accessKeyId: string
  secretAccessKey: string
  region: string
}

/**
 * Retrieves AWS SES credentials for outbound email dispatch.
 * Throws a descriptive error if AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY is missing.
 */
export function getSesCredentials(): SesCredentials {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim()
  const region = (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1').trim()

  if (!accessKeyId) {
    throw new Error('[secrets] Missing required server environment variable: AWS_ACCESS_KEY_ID')
  }
  if (!secretAccessKey) {
    throw new Error('[secrets] Missing required server environment variable: AWS_SECRET_ACCESS_KEY')
  }

  return {
    accessKeyId,
    secretAccessKey,
    region,
  }
}

// ============================================================================
// 4. Upstash Redis Server Configuration
// ============================================================================

export interface UpstashRedisConfig {
  url: string
  token: string
}

/**
 * Retrieves Upstash Redis credentials for server-side rate-limiting and cache state.
 * Throws a descriptive error if UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is missing.
 */
export function getUpstashRedisConfig(): UpstashRedisConfig {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim()
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

  if (!url) {
    throw new Error('[secrets] Missing required server environment variable: UPSTASH_REDIS_REST_URL')
  }
  if (!token) {
    throw new Error('[secrets] Missing required server environment variable: UPSTASH_REDIS_REST_TOKEN')
  }

  return {
    url,
    token,
  }
}

/**
 * Alias for getUpstashRedisConfig
 */
export const getRedisConfig = getUpstashRedisConfig

// ============================================================================
// 5. Direct SMTP (mailcow) Configuration
// ============================================================================

export interface SmtpServerConfig {
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  from: string
}

/**
 * Retrieves direct SMTP credentials for sending mail without n8n as an
 * intermediary (e.g. mailcow's dispatch@ mailbox). Throws a descriptive
 * error if SMTP_HOST, SMTP_USER, or SMTP_PASSWORD is missing.
 */
export function getSmtpConfig(): SmtpServerConfig {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const password = process.env.SMTP_PASSWORD?.trim()

  if (!host) {
    throw new Error('[secrets] Missing required server environment variable: SMTP_HOST')
  }
  if (!user) {
    throw new Error('[secrets] Missing required server environment variable: SMTP_USER')
  }
  if (!password) {
    throw new Error('[secrets] Missing required server environment variable: SMTP_PASSWORD')
  }

  const port = Number(process.env.SMTP_PORT?.trim() || '587')
  const secure = process.env.SMTP_SECURE?.trim().toLowerCase() === 'true' || port === 465
  const from = process.env.SMTP_FROM?.trim() || user

  return { host, port, secure, user, password, from }
}

/**
 * True when direct SMTP credentials are present in the environment, without
 * throwing — use this to branch between Listmonk and direct-SMTP dispatch.
 */
export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD?.trim())
}

/**
 * Additional sending mailboxes beyond the default SMTP_USER, for campaigns
 * that need to send as a specific address (e.g. payments@gateways.global
 * instead of dispatch@gateways.global). Set SMTP_ACCOUNTS as a JSON object
 * mapping the mailbox address to its password:
 *   SMTP_ACCOUNTS={"payments@gateways.global":"..."}
 * All accounts share the host/port/secure settings from SMTP_HOST/SMTP_PORT.
 */
export function getSmtpAccounts(): Record<string, string> {
  const raw = process.env.SMTP_ACCOUNTS?.trim()
  if (!raw) return {}

  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>
    }
  } catch (err) {
    console.error('[secrets] Failed to parse SMTP_ACCOUNTS as JSON:', err)
  }
  return {}
}

// ============================================================================
// 6. Seed Account Credentials for Inbox Placement Testing
// ============================================================================

/**
 * Retrieves configured seed mailbox IMAP credentials from SEED_CREDENTIALS
 * (JSON object mapping credential_ref or email to password).
 */
export function getSeedCredentials(): Record<string, string> {
  const raw = process.env.SEED_CREDENTIALS?.trim()
  if (!raw) return {}

  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>
    }
  } catch (err) {
    console.error('[secrets] Failed to parse SEED_CREDENTIALS as JSON:', err)
  }
  return {}
}

/**
 * Resolves password for a specific seed account credential_ref:
 * 1. Checks SEED_CREDENTIALS JSON map
 * 2. Checks process.env[credential_ref] directly
 */
export function getSeedCredential(credentialRef: string): string | null {
  if (!credentialRef) return null
  const map = getSeedCredentials()
  if (map[credentialRef]) return map[credentialRef]
  if (process.env[credentialRef]) return process.env[credentialRef]!.trim()
  return null
}
