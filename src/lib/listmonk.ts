/**
 * Server-side Listmonk API client.
 *
 * Implements typed interactions with Listmonk newsletter/mailing list manager:
 * - Campaign CRUD & status transitions (start, pause, cancel)
 * - Campaign statistics retrieval & rate calculation
 * - Subscriber querying & blocklist verification
 * - Configurable authentication (token header / Basic auth)
 */

import type {
  ListmonkCampaign,
  ListmonkCampaignStats,
  ListmonkCampaignStatus,
  ListmonkCampaignType,
  ListmonkContentType,
  ListmonkCreateCampaignInput,
  ListmonkSubscriber,
  ListmonkBlocklistEntry,
} from './contracts'

export type {
  ListmonkCampaign,
  ListmonkCampaignStats,
  ListmonkCampaignStatus,
  ListmonkCampaignType,
  ListmonkContentType,
  ListmonkCreateCampaignInput,
  ListmonkSubscriber,
  ListmonkBlocklistEntry,
}

export interface ListmonkConfig {
  baseUrl: string
  authHeader?: string
}

/**
 * Resolves Listmonk server connection settings from environment variables.
 * Supports:
 * - LISTMONK_API_URL / NEXT_PUBLIC_LISTMONK_API_URL
 * - LISTMONK_API_TOKEN (token <token>, Basic <creds>, or raw user:pass / token)
 * - LISTMONK_API_USER + LISTMONK_API_PASSWORD
 */
export function getListmonkConfig(): ListmonkConfig {
  const rawUrl =
    process.env.LISTMONK_API_URL ||
    process.env.NEXT_PUBLIC_LISTMONK_API_URL ||
    'http://localhost:9000'
  const baseUrl = rawUrl.replace(/\/+$/, '')

  const token = process.env.LISTMONK_API_TOKEN || process.env.LISTMONK_TOKEN || ''
  const user = process.env.LISTMONK_API_USER || process.env.LISTMONK_USER || ''
  const pass = process.env.LISTMONK_API_PASSWORD || process.env.LISTMONK_PASSWORD || ''

  let authHeader: string | undefined

  if (user && pass) {
    const creds = Buffer.from(`${user}:${pass}`).toString('base64')
    authHeader = `Basic ${creds}`
  } else if (token) {
    if (
      token.startsWith('Basic ') ||
      token.startsWith('token ') ||
      token.startsWith('Bearer ')
    ) {
      authHeader = token
    } else if (token.includes(':')) {
      const creds = Buffer.from(token).toString('base64')
      authHeader = `Basic ${creds}`
    } else {
      authHeader = `token ${token}`
    }
  }

  return { baseUrl, authHeader }
}

/**
 * Standard fetch headers for Listmonk API requests.
 */
export function getListmonkHeaders(customHeaders?: Record<string, string>): HeadersInit {
  const config = getListmonkConfig()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...customHeaders,
  }

  if (config.authHeader) {
    headers['Authorization'] = config.authHeader
  }

  return headers
}

/**
 * Base HTTP request wrapper for Listmonk API.
 */
export async function listmonkRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const { baseUrl } = getListmonkConfig()
  const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

  const headers = getListmonkHeaders(
    options.headers ? (options.headers as Record<string, string>) : undefined
  )

  const response = await fetch(url, {
    ...options,
    headers,
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(
      `Listmonk API error [${response.status} ${response.statusText}] at ${endpoint}: ${errorText}`
    )
  }

  if (response.status === 204) {
    return {} as T
  }

  return (await response.json()) as T
}

/**
 * Creates a new campaign in Listmonk.
 */
export async function createCampaign(
  input: ListmonkCreateCampaignInput
): Promise<ListmonkCampaign> {
  const payload = {
    name: input.name,
    subject: input.subject,
    lists: input.lists,
    from_email: input.from_email,
    type: input.type ?? 'regular',
    content_type: input.content_type ?? 'richtext',
    body: input.body ?? '',
    alt_body: input.alt_body,
    send_at: input.send_at,
    messenger: input.messenger ?? 'email',
    template_id: input.template_id,
    tags: input.tags,
  }

  const response = await listmonkRequest<{ data: ListmonkCampaign } | ListmonkCampaign>(
    '/api/campaigns',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  )

  return 'data' in response && response.data ? response.data : (response as ListmonkCampaign)
}

/**
 * Transitions a campaign to 'running' status.
 */
export async function startCampaign(
  campaignId: number | string
): Promise<{ success: boolean; status: string }> {
  await listmonkRequest(`/api/campaigns/${campaignId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'running' }),
  })
  return { success: true, status: 'running' }
}

/**
 * Transitions a campaign to 'paused' status.
 */
export async function pauseCampaign(
  campaignId: number | string
): Promise<{ success: boolean; status: string }> {
  await listmonkRequest(`/api/campaigns/${campaignId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'paused' }),
  })
  return { success: true, status: 'paused' }
}

/**
 * Transitions a campaign to 'cancelled' status.
 */
export async function cancelCampaign(
  campaignId: number | string
): Promise<{ success: boolean; status: string }> {
  await listmonkRequest(`/api/campaigns/${campaignId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status: 'cancelled' }),
  })
  return { success: true, status: 'cancelled' }
}

/**
 * Fetches campaign statistics by ID and derives computed delivery/complaint rates.
 */
export async function getCampaignStats(
  campaignId: number | string
): Promise<ListmonkCampaignStats> {
  let rawStats: Partial<ListmonkCampaignStats> = {}

  try {
    const res = await listmonkRequest<{ data: ListmonkCampaignStats } | ListmonkCampaignStats>(
      `/api/campaigns/${campaignId}/stats`
    )
    rawStats = 'data' in res && res.data ? res.data : (res as ListmonkCampaignStats)
  } catch {
    const campaign = await getCampaign(campaignId)
    rawStats = campaign.stats || {
      views: campaign.views ?? 0,
      clicks: campaign.clicks ?? 0,
      bounces: campaign.bounces ?? 0,
      sent: campaign.sent ?? 0,
      to_send: campaign.to_send ?? 0,
      total: (campaign.sent ?? 0) + (campaign.to_send ?? 0),
    }
  }

  const views = rawStats.views ?? 0
  const clicks = rawStats.clicks ?? 0
  const bounces = rawStats.bounces ?? 0
  const total = rawStats.total ?? 0
  const sent = rawStats.sent ?? 0
  const to_send = rawStats.to_send ?? 0
  const bounce_rate =
    rawStats.bounce_rate !== undefined
      ? rawStats.bounce_rate
      : sent > 0
      ? Number(((bounces / sent) * 100).toFixed(2))
      : 0
  const complaint_rate = rawStats.complaint_rate ?? 0

  return {
    views,
    clicks,
    bounces,
    total,
    sent,
    to_send,
    bounce_rate,
    complaint_rate,
  }
}

/**
 * Fetches campaign details by campaign ID.
 */
export async function getCampaign(
  campaignId: number | string
): Promise<ListmonkCampaign> {
  const response = await listmonkRequest<{ data: ListmonkCampaign } | ListmonkCampaign>(
    `/api/campaigns/${campaignId}`
  )
  return 'data' in response && response.data ? response.data : (response as ListmonkCampaign)
}

/**
 * Queries a paginated list of campaigns.
 */
export async function listCampaigns(query?: {
  page?: number
  per_page?: number
}): Promise<{ results: ListmonkCampaign[]; total: number }> {
  const params = new URLSearchParams()
  if (query?.page) params.set('page', String(query.page))
  if (query?.per_page) params.set('per_page', String(query.per_page))

  const queryString = params.toString() ? `?${params.toString()}` : ''
  const response = await listmonkRequest<
    | { data: { results: ListmonkCampaign[]; total: number } }
    | { data: ListmonkCampaign[] }
    | { results: ListmonkCampaign[]; total: number }
  >(`/api/campaigns${queryString}`)

  if ('data' in response && response.data) {
    if ('results' in response.data && Array.isArray(response.data.results)) {
      return {
        results: response.data.results,
        total: response.data.total ?? response.data.results.length,
      }
    }
    if (Array.isArray(response.data)) {
      return {
        results: response.data,
        total: response.data.length,
      }
    }
  }

  if ('results' in response && Array.isArray(response.results)) {
    return {
      results: response.results,
      total: response.total ?? response.results.length,
    }
  }

  return { results: [], total: 0 }
}

/**
 * Queries a paginated list of subscribers, optionally filtered by list ID.
 */
export async function listSubscribers(query?: {
  page?: number
  per_page?: number
  list_id?: number
}): Promise<{ results: ListmonkSubscriber[]; total: number }> {
  const params = new URLSearchParams()
  if (query?.page) params.set('page', String(query.page))
  if (query?.per_page) params.set('per_page', String(query.per_page))
  if (query?.list_id) params.set('list_id', String(query.list_id))

  const queryString = params.toString() ? `?${params.toString()}` : ''
  const response = await listmonkRequest<
    | { data: { results: ListmonkSubscriber[]; total: number } }
    | { data: ListmonkSubscriber[] }
    | { results: ListmonkSubscriber[]; total: number }
  >(`/api/subscribers${queryString}`)

  if ('data' in response && response.data) {
    if ('results' in response.data && Array.isArray(response.data.results)) {
      return {
        results: response.data.results,
        total: response.data.total ?? response.data.results.length,
      }
    }
    if (Array.isArray(response.data)) {
      return {
        results: response.data,
        total: response.data.length,
      }
    }
  }

  if ('results' in response && Array.isArray(response.results)) {
    return {
      results: response.results,
      total: response.total ?? response.results.length,
    }
  }

  return { results: [], total: 0 }
}

/**
 * Escapes a value for interpolation into a Listmonk `query` param, which is
 * evaluated server-side as a raw SQL WHERE-clause fragment against the
 * subscribers table. Only used for building `subscribers.email = '...'`
 * fragments below - doubling embedded single quotes is sufficient for that.
 */
function sqlQuoteLiteral(value: string): string {
  return value.replace(/'/g, "''")
}

/**
 * Listmonk (v5+) has no standalone blocklist collection - suppression is a
 * `status: 'blocklisted'` flag directly on the subscriber row, queried via
 * the same /api/subscribers endpoint as everything else. This maps that
 * subset of subscribers into the legacy ListmonkBlocklistEntry shape this
 * module still exposes.
 */
export async function getBlocklist(query?: {
  page?: number
  per_page?: number
}): Promise<{ results: ListmonkBlocklistEntry[]; total: number }> {
  const params = new URLSearchParams({ query: `subscribers.status = 'blocklisted'` })
  if (query?.page) params.set('page', String(query.page))
  if (query?.per_page) params.set('per_page', String(query.per_page))

  const response = await listmonkRequest<{
    data: { results: ListmonkSubscriber[]; total: number }
  }>(`/api/subscribers?${params.toString()}`)

  const results = response?.data?.results ?? []
  return {
    results: results.map((s) => ({
      id: s.id,
      email: s.email,
      type: 'manual',
      created_at: s.created_at,
    })),
    total: response?.data?.total ?? results.length,
  }
}

/**
 * Checks whether an email address is currently blocklisted in Listmonk.
 */
export async function isBlocklisted(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase()
  if (!normalized) return false

  try {
    const params = new URLSearchParams({
      query: `subscribers.email = '${sqlQuoteLiteral(normalized)}'`,
      per_page: '1',
    })
    const res = await listmonkRequest<{
      data: { results: ListmonkSubscriber[] }
    }>(`/api/subscribers?${params.toString()}`)

    const match = res?.data?.results?.[0]
    return match?.status === 'blocklisted'
  } catch (error) {
    console.error(`Error checking blocklist for ${email}:`, error)
    return false
  }
}

/**
 * Registers an email as blocklisted (unsubscribed), creating the
 * subscriber record if it doesn't exist yet, or flipping the status on the
 * existing one. Idempotent - safe to call repeatedly for the same email.
 */
export async function blocklistSubscriber(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase()
  if (!normalized) return

  const createRes = await fetch(`${getListmonkConfig().baseUrl}/api/subscribers`, {
    method: 'POST',
    headers: getListmonkHeaders(),
    body: JSON.stringify({
      email: normalized,
      name: normalized,
      status: 'blocklisted',
      lists: [],
      preconfirm_subscriptions: true,
    }),
  })

  if (createRes.ok) return
  if (createRes.status !== 409) {
    const errorText = await createRes.text().catch(() => '')
    throw new Error(
      `Listmonk API error [${createRes.status}] creating blocklisted subscriber: ${errorText}`
    )
  }

  // Email already exists as a subscriber - look it up and flip its status.
  const params = new URLSearchParams({
    query: `subscribers.email = '${sqlQuoteLiteral(normalized)}'`,
    per_page: '1',
  })
  const lookup = await listmonkRequest<{ data: { results: ListmonkSubscriber[] } }>(
    `/api/subscribers?${params.toString()}`
  )
  const existing = lookup?.data?.results?.[0]
  if (!existing) {
    throw new Error(
      `Listmonk reported ${normalized} already exists but it could not be found for blocklisting`
    )
  }

  await listmonkRequest(`/api/subscribers/blocklist`, {
    method: 'PUT',
    body: JSON.stringify({ ids: [existing.id] }),
  })
}
