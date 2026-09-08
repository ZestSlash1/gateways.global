import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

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
