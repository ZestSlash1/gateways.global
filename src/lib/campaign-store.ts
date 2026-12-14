import { create } from 'zustand'
import {
  fetchSendStats,
  fetchMailboxes,
  fetchMailboxWarmup,
  fetchAuditLog,
  fetchCampaigns,
  insertCampaign,
  insertMailboxRow,
  isValidUuid,
  isSupabaseConfigured,
  type SendStat,
  type MailboxWarmupRow,
  type AuditLogEntry,
} from './supabase'

export interface MailboxStatus {
  id: string
  email: string
  provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
  warmupStage: string
  /** Today's warmup cap (mailbox_warmup.daily_cap when available). */
  dailyLimit: number
  sentToday: number
  healthScore: number
  status: 'active' | 'warming' | 'paused'
  rampDay?: number | null
  /** The cap the warmup ramp grows toward. */
  targetCap?: number | null
  /** When it was archived (only set on archivedMailboxes entries). */
  archivedAt?: string | null
}

export interface Campaign {
  id: string
  name: string
  domain: string
  subject: string
  bodyTemplate: string
  status: 'draft' | 'running' | 'paused' | 'completed'
  totalLeads: number
  sentCount: number
  deliveredCount: number
  openedCount: number
  clickedCount?: number
  repliedCount: number
  bouncedCount: number
  throttling: {
    minDelaySeconds: number
    maxDelaySeconds: number
    maxPerHour: number
    selectedMailboxes: string[]
    trackOpens?: boolean
  }
  createdAt: string
}

export interface BlastQueueItem {
  id: string
  campaignId: string
  recipientEmail: string
  recipientData: Record<string, string>
  status: 'pending' | 'processing' | 'sent' | 'bounced' | 'failed'
  assignedMailbox?: string
  errorMessage?: string
  sentAt?: string
}

export interface BlastEvent {
  id: string
  type: 'sent' | 'delivered' | 'opened' | 'bounced' | 'replied'
  recipient: string
  mailbox: string
  timestamp: string
  campaignName: string
}

export interface CampaignStore {
  domain: string
  /** Highest warmup ramp_day among sending mailboxes (calendar days since start; 0 before load). */
  rampDay: number
  /**
   * Campaign sends over the last STATS_WINDOW_DAYS UTC days, from send_stats
   * (one row per day, written by the blast worker since SEND_HISTORY_START).
   */
  stats: {
    totalSent: number
    bounced: number
    clicked: number
    /** Opens / sends, only over campaigns that had open tracking on; null when none did. */
    openRate: number | null
  }
  /** True once loadRealData has completed at least once. */
  loaded: boolean
  /** When the nightly warmup job last evaluated a mailbox (its newest audit_log entry). */
  lastWarmupRun: string | null
  /** Every mailbox that is not archived. Archived ones live in archivedMailboxes. */
  mailboxes: MailboxStatus[]
  /** Archived mailboxes: paused, hidden everywhere except the manage table's Archived filter. */
  archivedMailboxes: MailboxStatus[]
  /** send_stats rows since SEND_HISTORY_START, oldest first (at most 30 days). */
  sendStatsRows: SendStat[]
  dataSource: 'mock' | 'supabase' | 'listmonk'
  mailboxWarmup: MailboxWarmupRow[]
  totalWarmupCap: number
  warmupSentToday: number
  warmupRemainingToday: number
  bouncesYesterday: number
  complaintsYesterday: number
  sentYesterday: number
  bounceRateYesterday: number
  complaintRateYesterday: number
  /**
   * Yesterday's numbers for paused (resting) mailboxes, kept apart from the
   * sending pool's so a rested domain's bad day isn't shown as the health of
   * the mailboxes that are actually sending.
   */
  restingYesterday: { sent: number; bounces: number; domains: string[] }
  recentWarmupRollback?: {
    occurred: boolean
    mailbox?: string
    date?: string
    reason?: string
    oldCap?: number
    newCap?: number
    sentYesterday?: number
    bouncesYesterday?: number
  }

  // Campaign & UI State
  campaigns: Campaign[]
  activeCampaignId: string | null
  recentEvents: BlastEvent[]
  setCampaigns: (campaigns: Campaign[]) => void
  /** Adds a campaign to the list; persists it in the background unless persist is false. */
  createCampaign: (data: Partial<Campaign>, options?: { persist?: boolean }) => Campaign
  /** Inserts the campaign row and waits for it; throws on failure. */
  saveCampaign: (campaign: Campaign) => Promise<void>
  pauseCampaign: (id: string) => Promise<void>
  resumeCampaign: (id: string) => Promise<void>
  toggleCampaignStatus: (id: string) => Promise<void>
  cancelCampaign: (id: string) => Promise<void>
  deleteCampaign: (id: string) => Promise<void>
  /** Name/subject/body/throttling only; status changes go through pause/resume/cancel. */
  modifyCampaign: (id: string, updates: Partial<Campaign>) => Promise<void>
  /** Starts sending; resolves with the server's warmup summary, throws its error. */
  fireBlast: (
    campaignId: string,
    options?: { leads?: any[]; recipients?: string[] }
  ) => Promise<{ allowed?: number; queuedRemainder?: number; warning?: string }>
  setActiveCampaignId: (id: string | null) => void
  addRecentEvent: (event: BlastEvent) => void
  setRecentEvents: (events: BlastEvent[]) => void

  // Mailbox Fleet Actions
  addMailbox: (mailbox: {
    email: string
    provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
    dailyLimit?: number
    warmupStage?: string
    status?: 'active' | 'warming' | 'paused'
    healthScore?: number
  }) => Promise<void>
  createGatewayMailbox: (
    prefix: string,
    displayName?: string,
    domains?: string | string[]
  ) => Promise<{
    success: boolean
    mailbox?: MailboxStatus
    mailboxes?: MailboxStatus[]
    count?: number
    skipped?: Array<{ domain: string; email: string; reason: string }>
    failed?: Array<{ domain: string; email: string; error: string }>
    error?: string
  }>
  /** Pauses or resumes a mailbox on the server; throws with the server's error. */
  setMailboxPaused: (email: string, paused: boolean) => Promise<void>
  /** Sets today's warmup cap on the server (clamped to the ramp's floor/target); returns the saved cap. */
  setMailboxDailyCap: (email: string, dailyCap: number) => Promise<number>
  /** Deletes one or more mailboxes from database and fleet; throws on failure. */
  deleteMailboxes: (emails: string[]) => Promise<{ ok: boolean; count?: number; error?: string }>
  /** Archives (pauses + hides) or restores mailboxes; throws on failure. */
  archiveMailboxes: (emails: string[], archive: boolean) => Promise<{ count: number }>


  // First-Run Onboarding Checklist
  testEmailSent: boolean
  setTestEmailSent: (sent: boolean) => void
  sendTestEmail: (
    toEmail: string,
    content?: { subject?: string; bodyTemplate?: string; from?: string }
  ) => Promise<{ success: boolean; messageId: string; error?: string; status?: number }>

  loadRealData: () => Promise<void>
  setDomain: (domain: string) => void
  setRampDay: (day: number) => void
}

/**
 * send_stats has only been written per day since the blast worker started
 * recounting it (deployed 2026-09-23). Earlier rows are partial leftovers
 * (and that day's campaigns and queue rows were deleted), so they are not
 * shown as history.
 */
export const SEND_HISTORY_START = '2026-09-23'
export const STATS_WINDOW_DAYS = 7

const initialMailboxes: MailboxStatus[] = []

const initialCampaigns: Campaign[] = []

const initialRecentEvents: BlastEvent[] = []

/** POSTs a campaign action to /api/campaigns/blast; throws the server's error after resyncing. */
async function runCampaignAction(get: () => CampaignStore, body: Record<string, unknown>): Promise<void> {
  if (typeof window === 'undefined') return
  let error: string | null = null
  try {
    const res = await fetch('/api/campaigns/blast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, domain: get().domain }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.ok === false) error = data.error || `Request failed (HTTP ${res.status})`
  } catch (err) {
    error = err instanceof Error ? err.message : 'Network error'
  }
  await get().loadRealData()
  if (error) throw new Error(error)
}

export const useCampaignStore = create<CampaignStore>((set, get) => {
  return {
    domain: 'gateways.global',
    rampDay: 0,
    stats: { totalSent: 0, bounced: 0, clicked: 0, openRate: null },
    loaded: false,
    lastWarmupRun: null,
    mailboxes: initialMailboxes,
    archivedMailboxes: [],
    sendStatsRows: [],
    dataSource: 'mock',
    mailboxWarmup: [],
    totalWarmupCap: 0,
    warmupSentToday: 0,
    warmupRemainingToday: 0,
    bouncesYesterday: 0,
    complaintsYesterday: 0,
    sentYesterday: 0,
    bounceRateYesterday: 0,
    complaintRateYesterday: 0,
    restingYesterday: { sent: 0, bounces: 0, domains: [] },
    recentWarmupRollback: {
      occurred: false,
    },

    // First-Run Onboarding Checklist
    testEmailSent: false,
    setTestEmailSent: (sent: boolean) => set({ testEmailSent: sent }),
    sendTestEmail: async (
      toEmail: string,
      content?: { subject?: string; bodyTemplate?: string; from?: string }
    ) => {
      try {
        const res = await fetch('/api/campaigns/send-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: toEmail,
            domain: get().domain,
            subject: content?.subject,
            bodyTemplate: content?.bodyTemplate,
            from: content?.from,
          }),
        })
        const body = await res.json().catch(() => ({}))

        if (!res.ok || !body.success) {
          return {
            success: false,
            messageId: '',
            status: res.status,
            error:
              res.status === 401
                ? 'Your session has expired — log in again and retry.'
                : body?.error || body?.message || `Request failed (HTTP ${res.status})`,
          }
        }

        set({ testEmailSent: true })
        return { success: true, messageId: body.messageId as string }
      } catch (err) {
        return {
          success: false,
          messageId: '',
          error: err instanceof Error ? err.message : 'Network error contacting the server.',
        }
      }
    },

    // Campaign State (UI Read-Through, No Simulation Ticker)
    campaigns: initialCampaigns,
    activeCampaignId: null,
    recentEvents: initialRecentEvents,

    setCampaigns: (campaigns: Campaign[]) => set({ campaigns }),

    createCampaign: (data: Partial<Campaign>, options?: { persist?: boolean }) => {
      const campaignUuid = data.id && isValidUuid(data.id) ? data.id : crypto.randomUUID()
      const newCampaign: Campaign = {
        id: campaignUuid,
        name: data.name || 'Untitled Blast Campaign',
        domain: data.domain || get().domain || 'gateways.global',
        subject: data.subject || '',
        bodyTemplate: data.bodyTemplate || '',
        status: data.status || 'draft',
        totalLeads: data.totalLeads ?? 0,
        sentCount: data.sentCount ?? 0,
        deliveredCount: data.deliveredCount ?? 0,
        openedCount: data.openedCount ?? 0,
        repliedCount: data.repliedCount ?? 0,
        bouncedCount: data.bouncedCount ?? 0,
        throttling: data.throttling || {
          minDelaySeconds: 20,
          maxDelaySeconds: 45,
          maxPerHour: 180,
          selectedMailboxes: [],
        },
        createdAt: data.createdAt || new Date().toISOString(),
      }

      set((state) => ({
        campaigns: [newCampaign, ...state.campaigns.filter((c) => c.id !== newCampaign.id)],
        activeCampaignId:
          newCampaign.status === 'running' ? newCampaign.id : state.activeCampaignId,
      }))

      // Asynchronously persist to Supabase
      if (typeof window !== 'undefined' && options?.persist !== false) {
        insertCampaign(newCampaign).catch((err) => {
          console.warn('[store] Failed to persist campaign to Supabase:', err)
        })
      }

      return newCampaign
    },

    saveCampaign: async (campaign: Campaign) => {
      const { error } = await insertCampaign(campaign)
      if (error) {
        set((state) => ({ campaigns: state.campaigns.filter((c) => c.id !== campaign.id) }))
        throw new Error(`Saving the campaign failed: ${error.message || error}`)
      }
    },

    // Each action updates the list optimistically, then waits for the server:
    // on failure it reloads the real state and throws the server's error.
    // (They used to fire-and-forget with .catch(() => {}), so a rejected or
    // rate-limited request left the UI showing a change that never happened.)
    pauseCampaign: async (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) => (c.id === id ? { ...c, status: 'paused' } : c)),
      }))
      await runCampaignAction(get, { campaignId: id, action: 'pause' })
    },

    resumeCampaign: async (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) => (c.id === id ? { ...c, status: 'running' } : c)),
        activeCampaignId: id,
      }))
      await runCampaignAction(get, { campaignId: id, action: 'resume' })
    },

    toggleCampaignStatus: async (id: string) => {
      const camp = get().campaigns.find((c) => c.id === id)
      if (!camp) return
      if (camp.status === 'running') {
        await get().pauseCampaign(id)
      } else {
        await get().resumeCampaign(id)
      }
    },

    cancelCampaign: async (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) => (c.id === id ? { ...c, status: 'completed' as const } : c)),
        activeCampaignId: state.activeCampaignId === id ? null : state.activeCampaignId,
      }))
      await runCampaignAction(get, { campaignId: id, action: 'cancel' })
    },

    deleteCampaign: async (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.filter((c) => c.id !== id),
        activeCampaignId: state.activeCampaignId === id ? null : state.activeCampaignId,
      }))
      await runCampaignAction(get, { campaignId: id, action: 'delete' })
    },

    modifyCampaign: async (id: string, updates: Partial<Campaign>) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) => (c.id === id ? { ...c, ...updates } : c)),
      }))
      await runCampaignAction(get, {
        campaignId: id,
        action: 'modify',
        name: updates.name,
        subject: updates.subject,
        bodyTemplate: updates.bodyTemplate,
        throttling: updates.throttling,
      })
    },

    fireBlast: async (campaignId: string, options?: { leads?: any[]; recipients?: string[] }) => {
      const campaign = get().campaigns.find((c) => c.id === campaignId)
      const previousStatus = campaign?.status

      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === campaignId ? { ...c, status: 'running' } : c
        ),
        activeCampaignId: campaignId,
      }))

      if (typeof window === 'undefined') return {}

      // A failed launch used to be swallowed, leaving the campaign shown as
      // running while nothing was sent.
      let error: string | null = null
      let summary: { allowed?: number; queuedRemainder?: number; warning?: string } = {}
      try {
        const res = await fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId,
            action: 'start',
            domain: get().domain,
            subject: campaign?.subject,
            bodyTemplate: campaign?.bodyTemplate,
            from_email: campaign?.throttling?.selectedMailboxes?.[0],
            fromMailboxes: campaign?.throttling?.selectedMailboxes,
            trackOpens: campaign?.throttling?.trackOpens ?? false,
            throttling: campaign?.throttling,
            leads: options?.leads,
            recipients: options?.recipients,
          }),
        })
        const body = await res.json().catch(() => ({}))
        if (!res.ok || body?.ok === false) {
          error = body?.error || `Launch failed (HTTP ${res.status})`
        } else {
          summary = { allowed: body.allowed, queuedRemainder: body.queuedRemainder, warning: body.warning }
        }
      } catch (err) {
        error = err instanceof Error ? err.message : 'Network error while launching'
      }

      if (error) {
        set((state) => ({
          campaigns: state.campaigns.map((c) =>
            c.id === campaignId ? { ...c, status: previousStatus || 'draft' } : c
          ),
        }))
        throw new Error(error)
      }
      return summary
    },

    setActiveCampaignId: (id: string | null) => set({ activeCampaignId: id }),

    addRecentEvent: (event: BlastEvent) =>
      set((state) => ({
        recentEvents: [event, ...state.recentEvents].slice(0, 30),
      })),

    setRecentEvents: (events: BlastEvent[]) => set({ recentEvents: events }),

    addMailbox: async (newMb) => {
      const warmupStage = newMb.warmupStage || 'Stage 1 (Initial)'
      const dailyLimit = newMb.dailyLimit ?? 250
      const healthScore = newMb.healthScore ?? 100
      const status = newMb.status || 'warming'

      const { data, error } = await insertMailboxRow({
        domain: get().domain,
        email: newMb.email,
        provider: newMb.provider,
        warmup_stage: warmupStage,
        daily_limit: dailyLimit,
        status,
        health_score: healthScore,
      })

      if (error) {
        throw error instanceof Error ? error : new Error('Failed to save mailbox')
      }

      const mailbox: MailboxStatus = {
        id: data?.id || `mb-${Date.now()}`,
        email: newMb.email,
        provider: newMb.provider,
        warmupStage,
        dailyLimit,
        sentToday: 0,
        healthScore,
        status,
      }
      set((state) => ({
        mailboxes: [mailbox, ...state.mailboxes],
      }))
    },

    createGatewayMailbox: async (prefix: string, displayName?: string, domains?: string | string[]) => {
      try {
        let domainPayload: { domain?: string; domains?: string[] } = {}
        if (Array.isArray(domains)) {
          domainPayload = { domains }
        } else if (domains) {
          domainPayload = { domain: domains }
        } else {
          domainPayload = { domain: get().domain || 'gateways.global' }
        }

        const res = await fetch('/api/mailboxes/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix, displayName, ...domainPayload }),
        })

        const data = await res.json()
        if (!res.ok || !data.ok) {
          return {
            success: false,
            error: data.error || 'Failed to create mailbox',
            skipped: data.skipped,
            failed: data.failed,
          }
        }

        const rawList: Array<{
          id: string
          email: string
          domain?: string
          provider?: string
          warmup_stage?: string
          daily_limit?: number
          sent_today?: number
          health_score?: number
          status?: 'active' | 'warming' | 'paused'
        }> = Array.isArray(data.mailboxes)
          ? data.mailboxes
          : data.mailbox
            ? [data.mailbox]
            : []

        const createdList: MailboxStatus[] = rawList.map((mb) => ({
          id: mb.id,
          email: mb.email,
          provider: (mb.provider as 'Custom SMTP' | 'Google Workspace' | 'Microsoft 365') || 'Custom SMTP',
          warmupStage: mb.warmup_stage || 'Day 1',
          dailyLimit: mb.daily_limit || 0,
          sentToday: mb.sent_today || 0,
          healthScore: mb.health_score || 100,
          status: mb.status || 'warming',
        }))

        if (createdList.length > 0) {
          const newEmails = new Set(createdList.map((m) => m.email))
          set((state) => ({
            mailboxes: [...createdList, ...state.mailboxes.filter((m) => !newEmails.has(m.email))],
          }))
        }

        // Reload warmup metrics in background
        get().loadRealData().catch((err) => console.warn('[store] loadRealData failed:', err))

        return {
          success: true,
          mailbox: createdList[0],
          mailboxes: createdList,
          count: createdList.length,
          skipped: data.skipped,
          failed: data.failed,
        }
      } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Network error' }
      }
    },

    setMailboxPaused: async (email: string, paused: boolean) => {
      const res = await fetch('/api/mailboxes/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, action: paused ? 'pause' : 'resume' }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)
      set((state) => ({
        mailboxes: state.mailboxes.map((mb) => (mb.email === email ? { ...mb, status: body.status } : mb)),
      }))
      await get().loadRealData()
    },

    setMailboxDailyCap: async (email: string, dailyCap: number) => {
      const res = await fetch('/api/mailboxes/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, action: 'set_cap', dailyCap }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)
      await get().loadRealData()
      return body.dailyCap as number
    },

    deleteMailboxes: async (emails: string[]) => {
      const cleanEmails = emails.map((e) => e.trim().toLowerCase()).filter(Boolean)
      if (cleanEmails.length === 0) return { ok: true, count: 0 }

      const res = await fetch('/api/mailboxes/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails: cleanEmails, action: 'delete' }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Deletion failed (HTTP ${res.status})`)

      const emailSet = new Set(cleanEmails)
      set((state) => ({
        mailboxes: state.mailboxes.filter((m) => !emailSet.has(m.email.toLowerCase())),
      }))

      await get().loadRealData()
      return { ok: true, count: body.deletedCount ?? cleanEmails.length }
    },

    archiveMailboxes: async (emails: string[], archive: boolean) => {
      const cleanEmails = emails.map((e) => e.trim().toLowerCase()).filter(Boolean)
      if (cleanEmails.length === 0) return { count: 0 }

      const res = await fetch('/api/mailboxes/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails: cleanEmails, action: archive ? 'archive' : 'unarchive' }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)

      await get().loadRealData()
      return { count: body.count ?? cleanEmails.length }
    },


    loadRealData: async () => {
      // Without a configured Supabase instance, keep the demo/mock defaults
      // so local dev and Storybook-style exploration still look populated.
      if (!isSupabaseConfigured) return

      const domain = get().domain
      const historyFrom = new Date(Date.now() - 29 * 24 * 3600 * 1000).toISOString().slice(0, 10)
      const [rows, mailboxRows, warmupRows, auditLogs, campaignRows, lastWarmupLogs] = await Promise.all([
        fetchSendStats(domain, `${historyFrom > SEND_HISTORY_START ? historyFrom : SEND_HISTORY_START}T00:00:00.000Z`),
        fetchMailboxes(domain),
        fetchMailboxWarmup(),
        // Every rollback in the alert window (the newest-20 read missed them
        // once the nightly job's ~8 rows/day pushed them out).
        fetchAuditLog({
          actions: ['warmup_rollback'],
          since: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
          limit: 200,
        }).catch((err) => {
          console.error('[campaign-store] rollback audit read failed:', err)
          return [] as AuditLogEntry[]
        }),
        fetchCampaigns(domain),
        fetchAuditLog({ actions: ['warmup_advance', 'warmup_rollback', 'warmup_hold'], limit: 1 }).catch((err) => {
          console.error('[campaign-store] warmup audit read failed:', err)
          return [] as AuditLogEntry[]
        }),
      ])

      // Only mailboxes that can send count toward today's capacity: paused
      // (resting) mailboxes have warmup rows too. sent_today is only rolled
      // over on the next send, so a row last used on an earlier day has sent
      // nothing today.
      const sendingEmails = new Set(
        mailboxRows.filter((m) => m.status !== 'paused').map((m) => m.email.toLowerCase())
      )
      const todayIso = new Date().toISOString().slice(0, 10)
      const sendingWarmup = warmupRows.filter((w) => sendingEmails.has(w.mailbox.toLowerCase()))
      const sentTodayOf = (w: (typeof warmupRows)[number]) =>
        w.last_sent_date === todayIso ? w.sent_today || 0 : 0

      const activeRampDay = sendingWarmup.length > 0
        ? Math.max(...sendingWarmup.map((w) => w.ramp_day))
        : 0

      const totalWarmupCap = sendingWarmup.reduce((sum, w) => sum + (w.daily_cap || 0), 0)

      const warmupSentToday = sendingWarmup.reduce((sum, w) => sum + sentTodayOf(w), 0)

      const warmupRemainingToday = Math.max(0, totalWarmupCap - warmupSentToday)

      // A row's *_yesterday values are only yesterday's if the row was rolled
      // over today; before the nightly job runs, yesterday is still in
      // *_today. Anything older is not "yesterday".
      const yesterdayIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10)
      const yesterdayOf = (w: (typeof warmupRows)[number]) =>
        w.last_sent_date === todayIso
          ? { sent: w.sent_yesterday || 0, bounces: w.bounces_yesterday || 0, complaints: w.complaints_yesterday || 0 }
          : w.last_sent_date === yesterdayIso
            ? { sent: w.sent_today || 0, bounces: w.bounces_today || 0, complaints: w.complaints_today || 0 }
            : { sent: 0, bounces: 0, complaints: 0 }
      // "Yesterday" is the sending pool's; paused mailboxes are reported
      // separately (restingYesterday). Mixing them showed gateways.global's
      // Gmail-block day as the health of the new, still-unused mailboxes.
      const restingWarmup = warmupRows.filter((w) => !sendingEmails.has(w.mailbox.toLowerCase()))
      // mailbox_warmup is what the sender enforces; the mailboxes row's
      // daily_limit/sent_today are only set at creation and go stale.
      const toMailboxStatus = (m: (typeof mailboxRows)[number]): MailboxStatus => {
        const w = warmupRows.find((row) => row.mailbox.toLowerCase() === m.email.toLowerCase())
        return {
          id: m.id,
          email: m.email,
          provider: m.provider,
          warmupStage: w ? `Day ${w.ramp_day}` : m.warmup_stage,
          dailyLimit: w ? w.daily_cap : m.daily_limit,
          sentToday: w ? sentTodayOf(w) : 0,
          healthScore: m.health_score,
          status: m.status,
          rampDay: w ? w.ramp_day : null,
          targetCap: w ? w.target_cap : null,
          archivedAt: m.archived_at ?? null,
        }
      }
      const bouncesYesterday = sendingWarmup.reduce((sum, w) => sum + yesterdayOf(w).bounces, 0)
      const complaintsYesterday = sendingWarmup.reduce((sum, w) => sum + yesterdayOf(w).complaints, 0)
      const sentYesterday = sendingWarmup.reduce((sum, w) => sum + yesterdayOf(w).sent, 0)
      const bounceRateYesterday = sentYesterday > 0 ? (bouncesYesterday / sentYesterday) * 100 : 0
      const complaintRateYesterday = sentYesterday > 0 ? (complaintsYesterday / sentYesterday) * 100 : 0
      const restingYesterday = {
        sent: restingWarmup.reduce((sum, w) => sum + yesterdayOf(w).sent, 0),
        bounces: restingWarmup.reduce((sum, w) => sum + yesterdayOf(w).bounces, 0),
        domains: Array.from(new Set(restingWarmup.map((w) => w.mailbox.split('@')[1]).filter(Boolean))).sort(),
      }

      // A cap cut in the last 48h on a mailbox that is still sending. (Cuts on
      // paused mailboxes don't affect what goes out.)
      const rollbackLog = auditLogs.find((l) => {
        if (l.action !== 'warmup_rollback' || !l.created_at) return false
        if (Date.now() - new Date(l.created_at).getTime() >= 48 * 3600 * 1000) return false
        const mailbox = String((l.detail as Record<string, unknown>)?.mailbox || '').toLowerCase()
        return !mailbox || sendingEmails.has(mailbox)
      })
      const rollbackDetail = (rollbackLog?.detail || {}) as Record<string, unknown>
      const recentWarmupRollback = rollbackLog
        ? {
            occurred: true,
            mailbox: rollbackDetail.mailbox as string | undefined,
            date: rollbackLog.created_at,
            reason: (rollbackDetail.reason as string) || 'Threshold breach',
            oldCap: rollbackDetail.old_cap as number,
            newCap: rollbackDetail.new_cap as number,
            sentYesterday: rollbackDetail.sent_yesterday as number,
            bouncesYesterday: rollbackDetail.bounces_yesterday as number,
          }
        : { occurred: false }

      // Last STATS_WINDOW_DAYS UTC days of campaign sends (today included).
      const windowStart = new Date(Date.now() - (STATS_WINDOW_DAYS - 1) * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10)
      const windowRows = rows.filter((r) => r.created_at.slice(0, 10) >= windowStart)
      const windowTotals = windowRows.reduce(
        (acc, r) => ({
          sent: acc.sent + (r.sent_count || 0),
          bounced: acc.bounced + (r.bounced_count || 0),
        }),
        { sent: 0, bounced: 0 }
      )
      // Opens only mean something for campaigns that embedded the pixel
      // (opt-in, off by default); clicks are tracked for every campaign.
      const tracked = campaignRows.filter((c) => c.throttling?.trackOpens)
      const trackedSent = tracked.reduce((sum, c) => sum + (c.sentCount || 0), 0)
      const trackedOpened = tracked.reduce((sum, c) => sum + (c.openedCount || 0), 0)
      const openRate = trackedSent > 0 ? Math.round((trackedOpened / trackedSent) * 1000) / 10 : null
      const clicked = campaignRows.reduce((sum, c) => sum + (c.clickedCount || 0), 0)

      // Campaigns: the DB is the source of truth (deleted ones disappear);
      // keep only local campaigns whose insert may not have landed yet.
      const dbIds = new Set(campaignRows.map((c) => c.id))
      const mergedCampaigns = [
        ...get().campaigns.filter((c) => !dbIds.has(c.id) && isValidUuid(c.id) && c.status === 'draft'),
        ...campaignRows,
      ]

      set({
        rampDay: activeRampDay,
        mailboxWarmup: warmupRows,
        totalWarmupCap,
        warmupSentToday,
        warmupRemainingToday,
        bouncesYesterday,
        complaintsYesterday,
        sentYesterday,
        bounceRateYesterday,
        complaintRateYesterday,
        restingYesterday,
        recentWarmupRollback,
        sendStatsRows: rows,
        dataSource: 'supabase',
        loaded: true,
        lastWarmupRun: lastWarmupLogs[0]?.created_at ?? null,
        campaigns: mergedCampaigns,
        stats: { totalSent: windowTotals.sent, bounced: windowTotals.bounced, clicked, openRate },
        mailboxes: mailboxRows.filter((m) => !m.archived_at).map(toMailboxStatus),
        archivedMailboxes: mailboxRows.filter((m) => m.archived_at).map(toMailboxStatus),
      })
    },

    setDomain: (domain) => set({ domain }),
    setRampDay: (rampDay) => set({ rampDay }),
  }
})
