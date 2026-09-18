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

export async function fetchSendStats(domain: string): Promise<SendStat[]> {
  if (!supabase) {
    // Return structured realistic data when Supabase credentials are pending
    return [
      { id: '1', created_at: '2026-09-01', domain, sent_count: 500, delivered_count: 498, bounced_count: 2, opened_count: 220, clicked_count: 65, replied_count: 32 },
      { id: '2', created_at: '2026-09-02', domain, sent_count: 1000, delivered_count: 994, bounced_count: 6, opened_count: 450, clicked_count: 130, replied_count: 68 },
      { id: '3', created_at: '2026-09-03', domain, sent_count: 1800, delivered_count: 1785, bounced_count: 15, opened_count: 820, clicked_count: 240, replied_count: 125 },
      { id: '4', created_at: '2026-09-04', domain, sent_count: 2500, delivered_count: 2480, bounced_count: 20, opened_count: 1150, clicked_count: 350, replied_count: 182 },
      { id: '5', created_at: '2026-09-05', domain, sent_count: 3500, delivered_count: 3470, bounced_count: 30, opened_count: 1610, clicked_count: 490, replied_count: 260 },
      { id: '6', created_at: '2026-09-06', domain, sent_count: 4500, delivered_count: 4465, bounced_count: 35, opened_count: 2100, clicked_count: 620, replied_count: 340 },
    ]
  }

  const { data, error } = await supabase
    .from('send_stats')
    .select('*')
    .eq('domain', domain)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('Error fetching Supabase send_stats:', error)
    return []
  }

  return data as SendStat[]
}

export interface MailboxRow {
  id: string
  email: string
  provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
  warmup_stage: string
  daily_limit: number
  sent_today: number
  health_score: number
  status: 'active' | 'warming' | 'paused'
}

export async function fetchMailboxes(domain: string): Promise<MailboxRow[]> {
  if (!supabase) {
    return []
  }

  // Explicit column list — this runs from the browser (anon key), so never select
  // smtp_password here. That column is only ever read server-side in mailer.ts.
  const { data, error } = await supabase
    .from('mailboxes')
    .select('id, domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status, created_at')
    .eq('domain', domain)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('Error fetching Supabase mailboxes:', error)
    return []
  }

  return data as MailboxRow[]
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
  if (!supabase) {
    return [
      {
        mailbox: 'dispatch@gateways.global',
        started_at: '2026-09-16T19:44:07.000Z',
        ramp_day: 2,
        daily_cap: 250,
        target_cap: 25000,
        sent_today: 0,
        bounces_today: 0,
        complaints_today: 0,
        bounces_yesterday: 0,
        complaints_yesterday: 0,
        sent_yesterday: 0,
        consecutive_clean_days: 0,
        last_sent_date: '2026-09-17',
      },
      {
        mailbox: 'payments@gateways.global',
        started_at: '2026-09-16T19:44:07.000Z',
        ramp_day: 2,
        daily_cap: 250,
        target_cap: 25000,
        sent_today: 0,
        bounces_today: 0,
        complaints_today: 0,
        bounces_yesterday: 0,
        complaints_yesterday: 0,
        sent_yesterday: 0,
        consecutive_clean_days: 0,
        last_sent_date: '2026-09-17',
      },
    ]
  }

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

export async function fetchCampaigns(domain: string): Promise<Campaign[]> {
  if (!supabase) {
    return [
      {
        id: 'camp-q3-enterprise',
        name: 'Q3 Enterprise Outreach',
        domain: domain || 'gateways.global',
        subject: '{Quick question|Touching base regarding} {{company}} deliverability',
        bodyTemplate: 'Hi {{firstName}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nBest,\nAlex',
        status: 'running',
        totalLeads: 1200,
        sentCount: 420,
        deliveredCount: 416,
        openedCount: 198,
        repliedCount: 38,
        bouncedCount: 4,
        throttling: {
          minDelaySeconds: 20,
          maxDelaySeconds: 45,
          maxPerHour: 180,
          selectedMailboxes: ['alex@' + (domain || 'gateways.global'), 'enterprise@' + (domain || 'gateways.global')],
        },
        createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
      },
      {
        id: 'camp-saas-founders',
        name: 'SaaS Founders Cold Ramp',
        domain: domain || 'gateways.global',
        subject: '{Scaling outbound|Cold email deliverability} for {{company}}',
        bodyTemplate: 'Hey {{firstName}},\n\nSaw your product update. Wanted to see how your team handles inbox warmup.',
        status: 'paused',
        totalLeads: 850,
        sentCount: 310,
        deliveredCount: 308,
        openedCount: 142,
        repliedCount: 29,
        bouncedCount: 2,
        throttling: {
          minDelaySeconds: 30,
          maxDelaySeconds: 60,
          maxPerHour: 120,
          selectedMailboxes: ['sarah.m@' + (domain || 'gateways.global')],
        },
        createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      },
      {
        id: 'camp-fintech-q2',
        name: 'FinTech Growth Leaders',
        domain: domain || 'gateways.global',
        subject: 'Infrastructure benchmark for {{company}}',
        bodyTemplate: 'Hi {{firstName}}, sharing our latest benchmark on fintech deliverability rates.',
        status: 'completed',
        totalLeads: 500,
        sentCount: 500,
        deliveredCount: 498,
        openedCount: 284,
        repliedCount: 61,
        bouncedCount: 2,
        throttling: {
          minDelaySeconds: 15,
          maxDelaySeconds: 30,
          maxPerHour: 200,
          selectedMailboxes: ['outreach@' + (domain || 'gateways.global')],
        },
        createdAt: new Date(Date.now() - 3600000 * 72).toISOString(),
      },
    ]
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
    }

    return { data: data || row, error }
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
    return { ok: true }
  }

  try {
    const { error } = await supabase
      .from('campaigns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', campaignId)

    if (error) {
      console.error('Error updating campaign status in Supabase:', error)
      return { ok: false }
    }

    return { ok: true }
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

export async function fetchBlastQueueRows(options?: {
  campaignId?: string
  status?: string
  search?: string
  limit?: number
}): Promise<BlastQueueRow[]> {
  const limit = options?.limit || 100
  if (!supabase) return []
  try {
    let query = supabase
      .from('blast_queue')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (options?.campaignId && isValidUuid(options.campaignId)) {
      query = query.eq('campaign_id', options.campaignId)
    }
    if (options?.status && options.status !== 'all') {
      query = query.eq('status', options.status)
    }
    if (options?.search) {
      query = query.ilike('recipient_email', `%${options.search.trim()}%`)
    }

    const { data, error } = await query
    if (error) {
      console.error('Error fetching blast_queue rows:', error)
      return []
    }
    return (data || []) as BlastQueueRow[]
  } catch (err) {
    console.error('Exception fetching blast_queue rows:', err)
    return []
  }
}

export async function recordOpenTracking(campaignId?: string, recipientEmail?: string): Promise<boolean> {
  if (!supabase) return true
  try {
    if (recipientEmail) {
      const email = recipientEmail.trim().toLowerCase()
      let q = supabase
        .from('blast_queue')
        .update({ status: 'opened', opened_at: new Date().toISOString() })
        .eq('recipient_email', email)
      if (campaignId && isValidUuid(campaignId)) {
        q = q.eq('campaign_id', campaignId)
      }
      await q
    }

    if (campaignId && isValidUuid(campaignId)) {
      const { data: camp } = await supabase
        .from('campaigns')
        .select('opened_count, domain')
        .eq('id', campaignId)
        .single()
      if (camp) {
        await supabase
          .from('campaigns')
          .update({
            opened_count: (camp.opened_count || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', campaignId)

        if (camp.domain) {
          const today = new Date().toISOString().slice(0, 10)
          const { data: existingStat } = await supabase
            .from('send_stats')
            .select('*')
            .eq('domain', camp.domain)
            .gte('created_at', `${today}T00:00:00`)
            .maybeSingle()
          if (existingStat) {
            await supabase
              .from('send_stats')
              .update({ opened_count: (existingStat.opened_count || 0) + 1 })
              .eq('id', existingStat.id)
          }
        }
      }
    }
    return true
  } catch (err) {
    console.error('[tracking] Exception in recordOpenTracking:', err)
    return false
  }
}

export async function recordClickTracking(campaignId?: string, recipientEmail?: string): Promise<boolean> {
  if (!supabase) return true
  try {
    if (recipientEmail) {
      const email = recipientEmail.trim().toLowerCase()
      let q = supabase
        .from('blast_queue')
        .update({ status: 'clicked', clicked_at: new Date().toISOString() })
        .eq('recipient_email', email)
      if (campaignId && isValidUuid(campaignId)) {
        q = q.eq('campaign_id', campaignId)
      }
      await q
    }

    if (campaignId && isValidUuid(campaignId)) {
      const { data: camp } = await supabase
        .from('campaigns')
        .select('clicked_count, replied_count, domain')
        .eq('id', campaignId)
        .single()
      if (camp) {
        await supabase
          .from('campaigns')
          .update({
            clicked_count: ((camp as any).clicked_count || 0) + 1,
            replied_count: (camp.replied_count || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', campaignId)

        if (camp.domain) {
          const today = new Date().toISOString().slice(0, 10)
          const { data: existingStat } = await supabase
            .from('send_stats')
            .select('*')
            .eq('domain', camp.domain)
            .gte('created_at', `${today}T00:00:00`)
            .maybeSingle()
          if (existingStat) {
            await supabase
              .from('send_stats')
              .update({
                clicked_count: (existingStat.clicked_count || 0) + 1,
                replied_count: (existingStat.replied_count || 0) + 1,
              })
              .eq('id', existingStat.id)
          }
        }
      }
    }
    return true
  } catch (err) {
    console.error('[tracking] Exception in recordClickTracking:', err)
    return false
  }
}

export async function updateCampaignRecord(
  campaignId: string,
  updates: Record<string, any>
): Promise<{ ok: boolean; error?: any }> {
  if (!campaignId || !isValidUuid(campaignId)) {
    return { ok: false }
  }

  if (!supabase) {
    return { ok: true }
  }

  try {
    const { error } = await supabase
      .from('campaigns')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', campaignId)

    if (error) {
      console.error('Error updating campaign in Supabase:', error)
      return { ok: false, error }
    }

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
    return { ok: true }
  }

  try {
    // 1. Remove queued recipients for this campaign
    await supabase.from('blast_queue').delete().eq('campaign_id', campaignId)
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

export async function fetchLeads(domain: string): Promise<LeadRow[]> {
  if (!supabase) return []

  try {
    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching leads from Supabase:', error)
      return []
    }

    return (data || []) as LeadRow[]
  } catch (err) {
    console.error('Exception fetching leads from Supabase:', err)
    return []
  }
}

export async function insertLeadRows(
  rows: Array<Omit<LeadRow, 'updated_at'>>
): Promise<{ count: number; error: any }> {
  if (!supabase || rows.length === 0) {
    return { count: 0, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('leads')
      .upsert(rows, { onConflict: 'domain,email' })
      .select('id')

    if (error) {
      console.error('Error inserting leads into Supabase:', error)
      return { count: 0, error }
    }

    return { count: data ? data.length : rows.length, error: null }
  } catch (err) {
    console.error('Exception inserting leads into Supabase:', err)
    return { count: 0, error: err }
  }
}

export async function updateLeadRow(
  id: string,
  partial: Record<string, unknown>
): Promise<{ ok: boolean }> {
  if (!supabase) return { ok: true }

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
  if (!supabase || ids.length === 0) return { ok: true }

  try {
    const { error } = await supabase.from('leads').delete().in('id', ids)
    if (error) {
      console.error('Error deleting leads from Supabase:', error)
      return { ok: false }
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

    if (error) {
      console.error('Error fetching suppression list from Supabase:', error)
      return mockSuppressionList.filter((item) => item.domain === domain)
    }

    return (data || []) as SuppressionItem[]
  } catch (err) {
    console.error('Exception fetching suppression list from Supabase:', err)
    return mockSuppressionList.filter((item) => item.domain === domain)
  }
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

    return { data: data as SuppressionItem, error: null }
  } catch (err) {
    console.error('Exception inserting into suppression_list:', err)
    return { data: null, error: err }
  }
}

export async function fetchDomainSettings(domain: string): Promise<DomainSettings | null> {
  if (!supabase) {
    return (
      mockDomainSettings[domain] || {
        domain,
        business_name: 'Gateways Global Inc.',
        mailing_address: '100 Montgomery St, Suite 1500, San Francisco, CA 94104',
        unsubscribe_url: `https://${domain}/unsubscribe`,
        updated_at: new Date().toISOString(),
      }
    )
  }

  try {
    const { data, error } = await supabase
      .from('domain_settings')
      .select('*')
      .eq('domain', domain)
      .maybeSingle()

    if (error) {
      console.error('Error fetching domain_settings from Supabase:', error)
      return mockDomainSettings[domain] || null
    }

    return (data as DomainSettings) || null
  } catch (err) {
    console.error('Exception fetching domain_settings from Supabase:', err)
    return mockDomainSettings[domain] || null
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

export async function fetchAuditLog(domainOrCampaignId?: {
  campaignId?: string
  limit?: number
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

    const { data, error } = await query

    if (error) {
      console.error('Error fetching audit_log from Supabase:', error)
      return []
    }

    return (data || []) as AuditLogEntry[]
  } catch (err) {
    console.error('Exception fetching audit_log from Supabase:', err)
    return []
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

export const STARTER_TEMPLATES: Omit<MessageTemplate, 'id' | 'domain' | 'created_at'>[] = [
  {
    name: 'Executive Enterprise Outreach',
    subject: '{Quick question|Touching base regarding} {{company}} deliverability',
    body_template: 'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nWould you have 10 minutes this week for a brief technical alignment?\n\nBest,\nAlex',
  },
  {
    name: 'SaaS Growth Teardown',
    subject: '{Scaling outbound|Cold email deliverability} for {{company}}',
    body_template: 'Hey {{firstName|there}},\n\nSaw your product update for {{company}}. Wanted to see how your growth team handles inbox warmup and domain reputation.\n\nWe put together a quick deliverability benchmark for teams at your stage.\n\nOpen to reviewing the breakdown?\n\nCheers,\nAlex',
  },
  {
    name: 'Partnership Touchpoint',
    subject: '{Exploring collaboration|Synergy inquiry} with {{company}}',
    body_template: 'Hi {{firstName|there}},\n\nFollowing up on {{company}}\'s expansion into enterprise accounts. We are partnering with category leaders to streamline multi-domain routing.\n\nLet me know if you\'re open to connecting briefly.\n\nRegards,\nAlex',
  },
]

export function getStarterTemplatesForDomain(domain: string): MessageTemplate[] {
  return STARTER_TEMPLATES.map((tmpl, idx) => ({
    id: `starter-${domain}-${idx + 1}`,
    domain,
    name: tmpl.name,
    subject: tmpl.subject,
    body_template: tmpl.body_template,
    created_at: new Date(Date.now() - (3 - idx) * 3600000).toISOString(),
  }))
}

export async function fetchMessageTemplates(domain: string): Promise<MessageTemplate[]> {
  if (!supabase) {
    const existing = mockMessageTemplates.filter((t) => t.domain === domain)
    if (existing.length === 0) {
      const starters = getStarterTemplatesForDomain(domain)
      starters.forEach((s) => mockMessageTemplates.push(s))
      return [...starters]
    }
    return existing
  }

  try {
    const { data, error } = await supabase
      .from('message_templates')
      .select('*')
      .eq('domain', domain)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching message_templates from Supabase:', error)
      const existing = mockMessageTemplates.filter((t) => t.domain === domain)
      if (existing.length === 0) {
        const starters = getStarterTemplatesForDomain(domain)
        starters.forEach((s) => mockMessageTemplates.push(s))
        return [...starters]
      }
      return existing
    }

    if (!data || data.length === 0) {
      const starters = getStarterTemplatesForDomain(domain)
      return starters
    }

    return (data || []) as MessageTemplate[]
  } catch (err) {
    console.error('Exception fetching message_templates from Supabase:', err)
    const existing = mockMessageTemplates.filter((t) => t.domain === domain)
    if (existing.length === 0) {
      const starters = getStarterTemplatesForDomain(domain)
      starters.forEach((s) => mockMessageTemplates.push(s))
      return [...starters]
    }
    return existing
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


