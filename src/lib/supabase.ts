import { createClient } from '@supabase/supabase-js'
import type { Campaign } from './campaign-store'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://db.gateways.global'
const supabaseAnonKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export type { Campaign }

export interface SendStat {
  id: string
  created_at: string
  domain: string
  sent_count: number
  delivered_count: number
  bounced_count: number
  opened_count: number
  clicked_count: number
  replied_count: number
}

/** send_stats rows (one per UTC day with sends) created on/after sinceIso, oldest first. */
export async function fetchSendStats(domain: string, sinceIso?: string): Promise<SendStat[]> {
  if (!supabase) return []

  let query = supabase.from('send_stats').select('*').eq('domain', domain)
  if (sinceIso) query = query.gte('created_at', sinceIso)
  const { data, error } = await query.order('created_at', { ascending: true }).range(0, 999)

  if (error) {
    console.error('Error fetching Supabase send_stats:', error)
    return []
  }

  return data as SendStat[]
}

export interface MailboxRow {
  id: string
  /** The mailbox's own sending domain (e.g. getgatewaysglobal.com). */
  domain: string
  email: string
  provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
  warmup_stage: string
  daily_limit: number
  sent_today: number
  health_score: number
  status: 'active' | 'warming' | 'paused'
  created_at?: string
  /** Set when archived: hidden from the dashboard, always paused. */
  archived_at?: string | null
}

/**
 * Every sending mailbox in the workspace. mailboxes.domain is the mailbox's
 * own sending domain, while the `domain` passed around the rest of the app is
 * the workspace key (gateways.global) -- filtering one by the other hid every
 * mailbox on getgatewaysglobal.com/.net from the dashboard and the campaign
 * wizard, which then had no sender to select.
 */
export async function fetchMailboxes(_workspaceDomain?: string): Promise<MailboxRow[]> {
  if (!supabase) {
    return []
  }

  // Explicit column list — this runs from the browser (anon key), so never select
  // smtp_password here. That column is only ever read server-side in mailer.ts.
  const columns = 'id, domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status, created_at'
  const read = (cols: string) => supabase!.from('mailboxes').select(cols).order('created_at', { ascending: true })
  let { data, error } = await read(`${columns}, archived_at`)

  // If archived_at is missing or not granted to the browser role, selecting it
  // fails the whole read ("permission denied for table mailboxes") and the
  // fleet shows empty; fall back to the old column list.
  if (error) {
    ;({ data, error } = await read(columns))
  }

  if (error) {
    console.error('Error fetching Supabase mailboxes:', error)
    return []
  }

  return (data || []) as unknown as MailboxRow[]
}

export interface MailboxWarmupRow {
  mailbox: string
  started_at: string
  ramp_day: number
  daily_cap: number
  target_cap: number
  sent_today: number
  bounces_today?: number
  complaints_today?: number
  bounces_yesterday?: number
  complaints_yesterday?: number
  sent_yesterday?: number
  consecutive_clean_days?: number
  last_sent_date: string | null
  updated_at?: string
}

export async function fetchMailboxWarmup(): Promise<MailboxWarmupRow[]> {
  if (!supabase) return []

  const { data, error } = await supabase
    .from('mailbox_warmup')
    .select('*')
    .order('mailbox', { ascending: true })

  if (error) {
    console.error('Error fetching Supabase mailbox_warmup:', error)
    return []
  }

  return (data || []) as MailboxWarmupRow[]
}

export interface NewMailboxInput {
  domain: string
  email: string
  provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
  warmup_stage: string
  daily_limit: number
  status: 'active' | 'warming' | 'paused'
  health_score: number
}

export async function insertMailboxRow(
  mailbox: NewMailboxInput
): Promise<{ data: MailboxRow | null; error: any }> {
  if (!supabase) {
    return {
      data: {
        id: `mb-${Date.now()}`,
        domain: mailbox.domain,
        email: mailbox.email,
        provider: mailbox.provider,
        warmup_stage: mailbox.warmup_stage,
        daily_limit: mailbox.daily_limit,
        sent_today: 0,
        health_score: mailbox.health_score,
        status: mailbox.status,
      },
      error: null,
    }
  }

  try {
    const { data, error } = await supabase
      .from('mailboxes')
      .insert(mailbox)
      .select()
      .single()

    if (error) {
      console.error('Error inserting Supabase mailbox:', error)
    }

    return { data, error }
  } catch (err) {
    console.error('Exception inserting Supabase mailbox:', err)
    return { data: null, error: err }
  }
}

export async function deleteMailboxRows(
  emails: string[]
): Promise<{ count: number; error: any }> {
  const cleanEmails = emails.map((e) => e.trim().toLowerCase()).filter(Boolean)
  if (cleanEmails.length === 0) return { count: 0, error: null }

  if (!supabase) {
    return { count: cleanEmails.length, error: null }
  }

  try {
    // 1. Delete associated warmup records
    const { error: warmupErr } = await supabase
      .from('mailbox_warmup')
      .delete()
      .in('mailbox', cleanEmails)

    if (warmupErr) {
      console.warn('[supabase] Warning deleting from mailbox_warmup:', warmupErr)
    }

    // 2. Delete mailboxes
    const { count, error } = await supabase
      .from('mailboxes')
      .delete({ count: 'exact' })
      .in('email', cleanEmails)

    if (error) {
      console.error('[supabase] Error deleting from mailboxes:', error)
      return { count: 0, error }
    }

    return { count: count ?? cleanEmails.length, error: null }
  } catch (err) {
    console.error('[supabase] Exception deleting mailboxes:', err)
    return { count: 0, error: err }
  }
}

export async function fetchCampaigns(domain: string): Promise<Campaign[]> {
  if (!supabase) {
    return []
  }

  try {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching Supabase campaigns:', error)
      return []
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      name: row.name,
      domain: row.domain,
      subject: row.subject,
      bodyTemplate: row.body_template ?? row.bodyTemplate ?? '',
      status: row.status,
      totalLeads: row.total_leads ?? row.totalLeads ?? 0,
      sentCount: row.sent_count ?? row.sentCount ?? 0,
      deliveredCount: row.delivered_count ?? row.deliveredCount ?? 0,
      openedCount: row.opened_count ?? row.openedCount ?? 0,
      clickedCount: row.clicked_count ?? row.clickedCount ?? 0,
      repliedCount: row.replied_count ?? row.repliedCount ?? 0,
      bouncedCount: row.bounced_count ?? row.bouncedCount ?? 0,
      throttling: row.throttling ?? {
        minDelaySeconds: 20,
        maxDelaySeconds: 45,
        maxPerHour: 180,
        selectedMailboxes: [],
      },
      createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
    }))
  } catch (err) {
    console.error('Exception fetching Supabase campaigns:', err)
    return []
  }
}

export function isValidUuid(id: unknown): boolean {
  if (typeof id !== 'string') return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim())
}

export async function insertCampaign(
  campaignData: Partial<Campaign> | Record<string, any>
): Promise<{ data: any; error: any }> {
  const raw = campaignData as any
  const id = isValidUuid(raw.id) ? String(raw.id) : crypto.randomUUID()
  const domain = (raw.domain as string) || 'gateways.global'
  const name = (raw.name as string) || `Campaign ${id.slice(0, 8)}`
  const subject = (raw.subject as string) || ''
  const body_template = (raw.body_template ?? raw.bodyTemplate ?? '') as string
  const status = (raw.status as string) || 'draft'
  const total_leads = Number(raw.total_leads ?? raw.totalLeads ?? 0)
  const sent_count = Number(raw.sent_count ?? raw.sentCount ?? 0)
  const delivered_count = Number(raw.delivered_count ?? raw.deliveredCount ?? 0)
  const opened_count = Number(raw.opened_count ?? raw.openedCount ?? 0)
  const replied_count = Number(raw.replied_count ?? raw.repliedCount ?? 0)
  const bounced_count = Number(raw.bounced_count ?? raw.bouncedCount ?? 0)
  const throttling = raw.throttling || {
    minDelaySeconds: 20,
    maxDelaySeconds: 45,
    maxPerHour: 180,
    selectedMailboxes: [],
  }

  const row = {
    id,
    domain,
    name,
    subject,
    body_template,
    status,
    total_leads,
    sent_count,
    delivered_count,
    opened_count,
    replied_count,
    bounced_count,
    throttling,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  if (!supabase) {
    return {
      data: row,
      error: null,
    }
  }

  try {
    const { data, error } = await supabase
      .from('campaigns')
      .insert(row)
      .select()
      .single()

    if (error) {
      console.error('Error inserting Supabase campaign:', error)
      return { data: null, error }
    }

    return { data, error: null }
  } catch (err) {
    console.error('Exception inserting Supabase campaign:', err)
    return { data: row, error: err }
  }
}

export interface BlastQueueLead {
  campaign_id?: string | null
  recipient_email: string
  recipient_data?: any
  status: string
  assigned_mailbox?: string
}

export async function insertBlastQueue(
  leads: BlastQueueLead[]
): Promise<{ count: number; error: any }> {
  if (!leads || leads.length === 0) {
    return { count: 0, error: null }
  }

  const cleanedLeads = leads.map((item) => ({
    ...item,
    campaign_id: isValidUuid(item.campaign_id) ? item.campaign_id : null,
  }))

  if (!supabase) {
    return { count: leads.length, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('blast_queue')
      .insert(cleanedLeads)
      .select('id')

    if (error) {
      console.error('Error inserting Supabase blast_queue:', error)
      return { count: 0, error }
    }

    return { count: data ? data.length : leads.length, error: null }
  } catch (err) {
    console.error('Exception inserting Supabase blast_queue:', err)
    return { count: 0, error: err }
  }
}

export async function updateCampaignStatus(
  campaignId: string,
  status: string
): Promise<{ ok: boolean }> {
  if (!campaignId) {
    return { ok: false }
  }

  if (!isValidUuid(campaignId)) {
    console.warn(`[Supabase] Cannot update campaign status for non-UUID: "${campaignId}"`)
    return { ok: false }
  }

  if (!supabase) {
    return { ok: false }
  }

  try {
    // .select() so an update that matched no row reports failure (it used to
    // say ok for a campaign that doesn't exist).
    const { data, error } = await supabase
      .from('campaigns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
      .select('id')

    if (error) {
      console.error('Error updating campaign status in Supabase:', error)
      return { ok: false }
    }

    return { ok: (data?.length ?? 0) > 0 }
  } catch (err) {
    console.error('Exception updating campaign status in Supabase:', err)
    return { ok: false }
  }
}

export interface BlastQueueRow {
  id: string
  campaign_id: string | null
  recipient_email: string
  recipient_data: Record<string, any>
  status: string
  assigned_mailbox?: string
  created_at: string
  sent_at?: string | null
  error_message?: string | null
}

/**
 * Open/click tracking. Only the opened_at / clicked_at timestamps are written
 * (the row's status stays 'sent', so a status CHECK can't reject the update),
 * and the campaign's counters are recounted from them: unique recipients, not
 * raw pixel hits. Clicks used to also bump replied_count, so every "reply"
 * figure in the UI was really a click -- nothing records replies.
 */
async function recordEngagement(
  kind: 'open' | 'click',
  campaignId?: string,
  recipientEmail?: string
): Promise<boolean> {
  if (!supabase) return false
  const column = kind === 'open' ? 'opened_at' : 'clicked_at'
  try {
    if (recipientEmail) {
      const email = recipientEmail.trim().toLowerCase()
      let q = supabase
        .from('blast_queue')
        .update({ [column]: new Date().toISOString() })
        .eq('recipient_email', email)
        .is(column, null)
      if (campaignId && isValidUuid(campaignId)) {
        q = q.eq('campaign_id', campaignId)
      }
      const { error } = await q
      if (error) {
        console.error(`[tracking] blast_queue ${column} update failed:`, error)
        return false
      }
    }

    if (campaignId && isValidUuid(campaignId)) {
      const { count, error } = await supabase
        .from('blast_queue')
        .select('id', { count: 'exact', head: true })
        .eq('campaign_id', campaignId)
        .not(column, 'is', null)
      if (error) {
        console.error(`[tracking] ${kind} recount failed:`, error)
        return false
      }
      const field = kind === 'open' ? 'opened_count' : 'clicked_count'
      const { error: updateError } = await supabase
        .from('campaigns')
        .update({ [field]: count ?? 0, updated_at: new Date().toISOString() })
        .eq('id', campaignId)
      if (updateError) console.error(`[tracking] campaigns.${field} update failed:`, updateError)
    }
    return true
  } catch (err) {
    console.error(`[tracking] Exception recording ${kind}:`, err)
    return false
  }
}

export function recordOpenTracking(campaignId?: string, recipientEmail?: string): Promise<boolean> {
  return recordEngagement('open', campaignId, recipientEmail)
}

export function recordClickTracking(campaignId?: string, recipientEmail?: string): Promise<boolean> {
  return recordEngagement('click', campaignId, recipientEmail)
}

export async function updateCampaignRecord(
  campaignId: string,
  updates: Record<string, any>
): Promise<{ ok: boolean; error?: any }> {
  if (!campaignId || !isValidUuid(campaignId)) {
    return { ok: false }
  }

  if (!supabase) {
    return { ok: false, error: new Error('Supabase is not configured') }
  }

  try {
    const { data, error } = await supabase
      .from('campaigns')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', campaignId)
      .select('id')

    if (error) {
      console.error('Error updating campaign in Supabase:', error)
      return { ok: false, error }
    }
    if (!data || data.length === 0) return { ok: false, error: new Error('Campaign not found') }

    return { ok: true }
  } catch (err) {
    console.error('Exception updating campaign in Supabase:', err)
    return { ok: false, error: err }
  }
}

export async function deleteCampaignRecord(
  campaignId: string
): Promise<{ ok: boolean; error?: any }> {
  if (!campaignId || !isValidUuid(campaignId)) {
    return { ok: false }
  }

  if (!supabase) {
    return { ok: false, error: new Error('Supabase is not configured') }
  }

  try {
    // 1. Remove queued recipients for this campaign
    const { error: queueError } = await supabase.from('blast_queue').delete().eq('campaign_id', campaignId)
    if (queueError) {
      console.error('Error deleting campaign queue rows:', queueError)
      return { ok: false, error: queueError }
    }
    // 2. Remove campaign record
    const { error } = await supabase.from('campaigns').delete().eq('id', campaignId)

    if (error) {
      console.error('Error deleting campaign from Supabase:', error)
      return { ok: false, error }
    }

    return { ok: true }
  } catch (err) {
    console.error('Exception deleting campaign from Supabase:', err)
    return { ok: false, error: err }
  }
}

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------

export interface LeadRow {
  id: string
  domain: string
  email: string
  first_name: string
  last_name: string
  company: string
  phone: string
  status: 'active' | 'unsubscribed' | 'bounced' | 'callback-requested'
  tags: string[]
  score: number
  custom_fields: Record<string, string>
  updated_at?: string
}

/**
 * Every lead for the workspace. PostgREST returns at most 1,000 rows per
 * request, so this pages through them -- a single select silently stopped at
 * 1,000, which capped the Leads page, the dashboard's audience count and any
 * campaign sent to "all active leads".
 */
export async function fetchLeads(domain: string): Promise<LeadRow[]> {
  if (!supabase) return []

  const pageSize = 1000
  const client = supabase
  try {
    const { count, error: countError } = await client
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('domain', domain)
    if (countError) {
      console.error('Error counting leads in Supabase:', countError)
      return []
    }
    const total = count ?? 0
    const pages: LeadRow[][] = new Array(Math.ceil(total / pageSize))
    const fetchPage = async (page: number) => {
      const from = page * pageSize
      const { data, error } = await client
        .from('leads')
        .select('*')
        .eq('domain', domain)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1)
      // A partial list would look complete, so a failed page fails the whole load.
      if (error) throw new Error(`Failed to load leads ${from}-${from + pageSize - 1}: ${error.message}`)
      pages[page] = (data || []) as LeadRow[]
    }
    // A few pages at a time rather than one long sequential walk.
    for (let start = 0; start < pages.length; start += 4) {
      await Promise.all(
        Array.from({ length: Math.min(4, pages.length - start) }, (_, i) => fetchPage(start + i))
      )
    }
    return pages.flat()
  } catch (err) {
    console.error('Exception fetching leads from Supabase:', err)
    throw err
  }
}

/**
 * Inserts leads that don't exist yet (by domain + email) and returns how many
 * were new. Existing leads are left untouched: this used to upsert, which
 * reset bounced/unsubscribed leads to 'active' and wiped their score, tags
 * and custom fields whenever the same address was imported or queued again.
 */
export async function insertLeadRows(
  rows: Array<Omit<LeadRow, 'updated_at'>>
): Promise<{ count: number; error: any }> {
  if (!supabase || rows.length === 0) {
    return { count: 0, error: supabase ? null : new Error('Supabase is not configured') }
  }

  let inserted = 0
  try {
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await supabase
        .from('leads')
        .upsert(rows.slice(i, i + 500), { onConflict: 'domain,email', ignoreDuplicates: true })
        .select('id')
      if (error) {
        console.error('Error inserting leads into Supabase:', error)
        return { count: inserted, error }
      }
      inserted += data ? data.length : 0
    }
    return { count: inserted, error: null }
  } catch (err) {
    console.error('Exception inserting leads into Supabase:', err)
    return { count: inserted, error: err }
  }
}

export async function updateLeadRow(
  id: string,
  partial: Record<string, unknown>
): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: false }

  try {
    const { error } = await supabase
      .from('leads')
      .update({ ...partial, updated_at: new Date().toISOString() })
      .eq('id', id)

    if (error) {
      console.error('Error updating lead in Supabase:', error)
      return { ok: false }
    }
    return { ok: true }
  } catch (err) {
    console.error('Exception updating lead in Supabase:', err)
    return { ok: false }
  }
}

export async function deleteLeadRows(ids: string[]): Promise<{ ok: boolean }> {
  if (ids.length === 0) return { ok: true }
  if (!supabase) return { ok: false }

  try {
    // Chunked: thousands of ids in one .in() filter overflow the URL.
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('leads').delete().in('id', ids.slice(i, i + 200))
      if (error) {
        console.error('Error deleting leads from Supabase:', error)
        return { ok: false }
      }
    }
    return { ok: true }
  } catch (err) {
    console.error('Exception deleting leads from Supabase:', err)
    return { ok: false }
  }
}

// ---------------------------------------------------------------------------
// Enforcement & UX Layer: Types and Helpers
// ---------------------------------------------------------------------------

export interface SuppressionItem {
  id?: string
  domain: string
  email: string
  reason: 'hard_bounce' | 'complaint' | 'unsubscribe' | 'manual'
  campaign_id?: string | null
  created_at?: string
}

/**
 * Every suppressed address (email-level: suppression applies across all
 * sending domains), paged past PostgREST's 1,000-row cap. Throws on error.
 */
export async function fetchAllSuppressions(): Promise<Array<{ email: string; reason: SuppressionItem['reason'] }>> {
  if (!supabase) throw new Error('Supabase is not configured')
  const out: Array<{ email: string; reason: SuppressionItem['reason'] }> = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('suppression_list')
      .select('email, reason')
      .order('email', { ascending: true })
      .range(from, from + 999)
    if (error) throw new Error(`suppression_list read failed: ${error.message}`)
    out.push(...((data || []) as typeof out))
    if (!data || data.length < 1000) return out
  }
}

export interface DomainSettings {
  domain: string
  business_name: string
  mailing_address: string
  unsubscribe_url: string
  throttling?: unknown
  updated_at?: string
}

export interface AuditLogEntry {
  id?: string
  actor: string
  action: string
  campaign_id?: string | null
  detail?: Record<string, any> | null
  created_at?: string
}

export interface MessageTemplate {
  id?: string
  domain: string
  name: string
  subject: string
  body_template: string
  created_at?: string
}

// In-memory fallbacks when Supabase is unconfigured / offline
const mockSuppressionList: SuppressionItem[] = []
const mockDomainSettings: Record<string, DomainSettings> = {}
const mockAuditLog: AuditLogEntry[] = []
const mockMessageTemplates: MessageTemplate[] = []

export async function fetchSuppressionList(domain: string): Promise<SuppressionItem[]> {
  if (!supabase) {
    return mockSuppressionList.filter((item) => item.domain === domain)
  }

  try {
    const { data, error } = await supabase
      .from('suppression_list')
      .select('*')
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    // Never fall back to the mock list here: that reported fake suppression
    // entries whenever the real query failed.
    if (error) {
      console.error('Error fetching suppression list from Supabase:', error)
      return []
    }

    return (data || []) as SuppressionItem[]
  } catch (err) {
    console.error('Exception fetching suppression list from Supabase:', err)
    return []
  }
}

/**
 * Which of `emails` are suppressed (any reason, any sending domain -- someone
 * who opted out of one domain's mail has opted out of this sender). Throws on
 * a database error so callers fail closed instead of treating everyone as
 * sendable.
 */
export async function fetchSuppressedEmails(emails: string[]): Promise<Map<string, string>> {
  const wanted = Array.from(new Set(emails.map((e) => (e || '').toLowerCase().trim()).filter(Boolean)))
  const found = new Map<string, string>()
  if (wanted.length === 0) return found

  if (!supabase) {
    for (const item of mockSuppressionList) {
      if (wanted.includes(item.email.toLowerCase())) found.set(item.email.toLowerCase(), item.reason)
    }
    return found
  }

  for (let i = 0; i < wanted.length; i += 500) {
    const { data, error } = await supabase
      .from('suppression_list')
      .select('email, reason')
      .in('email', wanted.slice(i, i + 500))
    if (error) throw new Error(`Suppression lookup failed: ${error.message}`)
    for (const row of data || []) found.set(String(row.email).toLowerCase(), row.reason)
  }
  return found
}

export async function insertSuppressionItem(
  item: Omit<SuppressionItem, 'id' | 'created_at'> & { id?: string; created_at?: string }
): Promise<{ data: SuppressionItem | null; error: any }> {
  if (!supabase) {
    const existingIndex = mockSuppressionList.findIndex(
      (s) => s.domain === item.domain && s.email.toLowerCase() === item.email.toLowerCase()
    )
    const record: SuppressionItem = {
      id: item.id || `supp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      domain: item.domain,
      email: item.email.toLowerCase(),
      reason: item.reason,
      campaign_id: item.campaign_id ?? null,
      created_at: item.created_at || new Date().toISOString(),
    }
    if (existingIndex >= 0) {
      mockSuppressionList[existingIndex] = record
    } else {
      mockSuppressionList.push(record)
    }
    return { data: record, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('suppression_list')
      .insert({
        ...item,
        email: item.email.toLowerCase(),
      })
      .select()
      .single()

    if (error) {
      console.error('Error inserting into suppression_list:', error)
      return { data: null, error }
    }

    // Update automation_runs heartbeat for suppression sync
    void (async () => {
      try {
        await supabase
          .from('automation_runs')
          .upsert(
            {
              job_id: 'suppression-sync',
              job_name: 'Suppression sync',
              last_run_at: new Date().toISOString(),
              status: 'ok',
              detail: { email: item.email.toLowerCase(), reason: item.reason, domain: item.domain },
            },
            { onConflict: 'job_id' }
          )
      } catch {
        // non-blocking
      }
    })()

    return { data: data as SuppressionItem, error: null }
  } catch (err) {
    console.error('Exception inserting into suppression_list:', err)
    return { data: null, error: err }
  }
}

export async function fetchDomainSettings(domain: string): Promise<DomainSettings | null> {
  if (!supabase) {
    return mockDomainSettings[domain] || null
  }

  try {
    const { data, error } = await supabase
      .from('domain_settings')
      .select('*')
      .eq('domain', domain)
      .maybeSingle()

    if (error) {
      console.error('Error fetching domain_settings from Supabase:', error)
      return null
    }

    return (data as DomainSettings) || null
  } catch (err) {
    console.error('Exception fetching domain_settings from Supabase:', err)
    return null
  }
}

export async function upsertDomainSettings(
  settings: DomainSettings
): Promise<{ data: DomainSettings | null; error: any }> {
  if (!supabase) {
    const updated: DomainSettings = {
      ...settings,
      updated_at: new Date().toISOString(),
    }
    mockDomainSettings[settings.domain] = updated
    return { data: updated, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('domain_settings')
      .upsert({
        ...settings,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single()

    if (error) {
      console.error('Error upserting domain_settings:', error)
      return { data: null, error }
    }

    return { data: data as DomainSettings, error: null }
  } catch (err) {
    console.error('Exception upserting domain_settings:', err)
    return { data: null, error: err }
  }
}

export interface EmailReply {
  id: string
  mailbox: string
  campaign_id: string | null
  from_email: string
  subject: string | null
  snippet: string | null
  kind: 'human' | 'auto' | 'unsubscribe'
  received_at: string | null
}

/** Replies the reply scanner found for a campaign, newest first. Throws on DB errors. */
export async function fetchCampaignReplies(campaignId: string, limit = 200): Promise<EmailReply[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('email_replies')
    .select('id, mailbox, campaign_id, from_email, subject, snippet, kind, received_at')
    .eq('campaign_id', campaignId)
    .order('received_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data as EmailReply[]) || []
}

export async function fetchAuditLog(domainOrCampaignId?: {
  campaignId?: string
  limit?: number
  /** Only these actions. */
  actions?: string[]
  /** Only entries created at/after this ISO time. */
  since?: string
}): Promise<AuditLogEntry[]> {
  const limit = domainOrCampaignId?.limit || 50

  if (!supabase) {
    let list = [...mockAuditLog]
    if (domainOrCampaignId?.campaignId) {
      list = list.filter((l) => l.campaign_id === domainOrCampaignId.campaignId)
    }
    return list.slice(0, limit)
  }

  try {
    let query = supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(limit)

    if (domainOrCampaignId?.campaignId) {
      query = query.eq('campaign_id', domainOrCampaignId.campaignId)
    }
    if (domainOrCampaignId?.actions?.length) query = query.in('action', domainOrCampaignId.actions)
    if (domainOrCampaignId?.since) query = query.gte('created_at', domainOrCampaignId.since)

    const { data, error } = await query

    // A failed read is an error; callers used to show "No audit records".
    if (error) throw new Error(`audit_log read failed: ${error.message}`)
    return (data || []) as AuditLogEntry[]
  } catch (err) {
    console.error('Exception fetching audit_log from Supabase:', err)
    throw err
  }
}

export async function insertAuditLog(
  entry: Omit<AuditLogEntry, 'id' | 'created_at'> & { id?: string; created_at?: string }
): Promise<{ data: AuditLogEntry | null; error: any }> {
  if (!supabase) {
    const record: AuditLogEntry = {
      id: entry.id || `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      actor: entry.actor,
      action: entry.action,
      campaign_id: entry.campaign_id ?? null,
      detail: entry.detail ?? null,
      created_at: entry.created_at || new Date().toISOString(),
    }
    mockAuditLog.unshift(record)
    return { data: record, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('audit_log')
      .insert(entry)
      .select()
      .single()

    if (error) {
      console.error('Error inserting into audit_log:', error)
      return { data: null, error }
    }

    return { data: data as AuditLogEntry, error: null }
  } catch (err) {
    console.error('Exception inserting into audit_log:', err)
    return { data: null, error: err }
  }
}

export async function fetchMessageTemplates(domain: string): Promise<MessageTemplate[]> {
  // Only templates the operator saved themselves - no canned/starter content.
  if (!supabase) {
    return mockMessageTemplates.filter((t) => t.domain === domain)
  }

  try {
    const { data, error } = await supabase
      .from('message_templates')
      .select('*')
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching message_templates from Supabase:', error)
      return []
    }

    return (data || []) as MessageTemplate[]
  } catch (err) {
    console.error('Exception fetching message_templates from Supabase:', err)
    return []
  }
}

export async function insertMessageTemplate(
  template: Omit<MessageTemplate, 'id' | 'created_at'> & { id?: string; created_at?: string }
): Promise<{ data: MessageTemplate | null; error: any }> {
  if (!supabase) {
    const record: MessageTemplate = {
      id: template.id || `tmpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      domain: template.domain,
      name: template.name,
      subject: template.subject,
      body_template: template.body_template,
      created_at: template.created_at || new Date().toISOString(),
    }
    mockMessageTemplates.unshift(record)
    return { data: record, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('message_templates')
      .insert(template)
      .select()
      .single()

    if (error) {
      console.error('Error inserting into message_templates:', error)
      return { data: null, error }
    }

    return { data: data as MessageTemplate, error: null }
  } catch (err) {
    console.error('Exception inserting into message_templates:', err)
    return { data: null, error: err }
  }
}

export async function deleteMessageTemplate(
  id: string
): Promise<{ ok: boolean; error?: any }> {
  if (!supabase) {
    const idx = mockMessageTemplates.findIndex((t) => t.id === id)
    if (idx >= 0) {
      mockMessageTemplates.splice(idx, 1)
      return { ok: true }
    }
    return { ok: true }
  }

  try {
    const { error } = await supabase
      .from('message_templates')
      .delete()
      .eq('id', id)

    if (error) {
      console.error('Error deleting from message_templates:', error)
      return { ok: false, error }
    }

    return { ok: true }
  } catch (err) {
    console.error('Exception deleting from message_templates:', err)
    return { ok: false, error: err }
  }
}

export interface AutomationRunRow {
  job_id: string
  job_name: string
  last_run_at: string
  status: string
  detail?: any
}

export async function fetchAutomationRuns(): Promise<Record<string, AutomationRunRow>> {
  const result: Record<string, AutomationRunRow> = {}
  if (!supabase) return result
  try {
    const { data, error } = await supabase
      .from('automation_runs')
      .select('*')
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        result[row.job_id] = row
      }
    }
  } catch (err) {
    console.error('Exception fetching automation_runs from Supabase:', err)
  }
  return result
}


