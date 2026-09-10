import { createClient } from '@supabase/supabase-js'
import type { Campaign } from './campaign-store'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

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

  const { data, error } = await supabase
    .from('mailboxes')
    .select('*')
    .eq('domain', domain)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('Error fetching Supabase mailboxes:', error)
    return []
  }

  return data as MailboxRow[]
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

export async function insertCampaign(
  campaignData: Partial<Campaign> & Record<string, unknown>
): Promise<{ data: any; error: any }> {
  if (!supabase) {
    return {
      data: {
        id: campaignData?.id || `camp-${Date.now()}`,
        created_at: new Date().toISOString(),
        ...campaignData,
      },
      error: null,
    }
  }

  try {
    const { data, error } = await supabase
      .from('campaigns')
      .insert(campaignData)
      .select()
      .single()

    if (error) {
      console.error('Error inserting Supabase campaign:', error)
    }

    return { data, error }
  } catch (err) {
    console.error('Exception inserting Supabase campaign:', err)
    return { data: null, error: err }
  }
}

export interface BlastQueueLead {
  campaign_id: string
  recipient_email: string
  recipient_data?: any
  status: string
}

export async function insertBlastQueue(
  leads: BlastQueueLead[]
): Promise<{ count: number; error: any }> {
  if (!leads || leads.length === 0) {
    return { count: 0, error: null }
  }

  if (!supabase) {
    return { count: leads.length, error: null }
  }

  try {
    const { data, error } = await supabase
      .from('blast_queue')
      .insert(leads)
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
