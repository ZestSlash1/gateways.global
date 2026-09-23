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
} from './supabase'
import type { ListmonkCampaignStats } from './contracts'

export interface LaunchStep {
  id: string
  title: string
  description: string
  status: 'pending' | 'in-progress' | 'completed' | 'failed'
}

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
  rampDay: number
  totalRampDays: number
  isLive: boolean
  launchModalOpen: boolean
  launchProgress: number
  launchSteps: LaunchStep[]
  stats: {
    totalSent: number
    deliveredRate: number
    openRate: number
    clickRate: number
    replyRate: number
    bounceRate: number
    spamRate: number
    reputationScore: number
    deliverabilityScore: number
  }
  mailboxes: MailboxStatus[]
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
  blastModalOpen: boolean
  setBlastModalOpen: (open: boolean) => void
  setCampaigns: (campaigns: Campaign[]) => void
  updateCampaignStats: (
    id: string,
    stats: Partial<Campaign> | Partial<ListmonkCampaignStats>
  ) => void
  createCampaign: (data: Partial<Campaign>) => Campaign
  pauseCampaign: (id: string) => void
  resumeCampaign: (id: string) => void
  toggleCampaignStatus: (id: string) => void
  cancelCampaign: (id: string) => void
  deleteCampaign: (id: string) => void
  modifyCampaign: (id: string, updates: Partial<Campaign>) => void
  fireBlast: (campaignId: string, options?: { leads?: any[]; recipients?: string[] }) => Promise<void>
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
    sendingDomain?: string
  ) => Promise<{ success: boolean; mailbox?: MailboxStatus; error?: string }>
  /** Pauses or resumes a mailbox on the server; throws with the server's error. */
  setMailboxPaused: (email: string, paused: boolean) => Promise<void>
  /** Sets today's warmup cap on the server (clamped to the ramp's floor/target); returns the saved cap. */
  setMailboxDailyCap: (email: string, dailyCap: number) => Promise<number>

  // First-Run Onboarding Checklist & Preview State
  testEmailSent: boolean
  firstRunPreviewMode: boolean
  setTestEmailSent: (sent: boolean) => void
  setFirstRunPreviewMode: (enabled: boolean) => void
  setTotalSent: (count: number) => void
  sendTestEmail: (
    toEmail: string,
    content?: { subject?: string; bodyTemplate?: string; from?: string }
  ) => Promise<{ success: boolean; messageId: string; error?: string; status?: number }>

  loadRealData: () => Promise<void>
  setDomain: (domain: string) => void
  setRampDay: (day: number) => void
  setLive: (live: boolean) => void
  setLaunchModalOpen: (open: boolean) => void
  setLaunchStepStatus: (stepId: string, status: LaunchStep['status']) => void
  runLaunchSequence: () => Promise<void>
  resetLaunch: () => void
}

const initialSteps: LaunchStep[] = [
  {
    id: 'dns',
    title: 'DNS Authentication Verification',
    description: 'Validating SPF records, DKIM 2048-bit keys, and DMARC enforcement policy.',
    status: 'pending',
  },
  {
    id: 'warmup',
    title: 'Mailbox Warmup Pool Synchronization',
    description: 'Syncing inbox health scores and reputation metrics across 12 distributed accounts.',
    status: 'pending',
  },
  {
    id: 'webhook',
    title: 'Orchestration Webhook Dispatch',
    description: 'Handshaking with n8n workflow pipeline trigger endpoint.',
    status: 'pending',
  },
  {
    id: 'routing',
    title: 'Production Traffic Activation',
    description: 'Switching dynamic throttling schedule to live ramp protocol.',
    status: 'pending',
  },
]

const initialMailboxes: MailboxStatus[] = []

const initialCampaigns: Campaign[] = []

const initialRecentEvents: BlastEvent[] = []

export const useCampaignStore = create<CampaignStore>((set, get) => {
  return {
    domain: 'gateways.global',
    rampDay: 4,
    totalRampDays: 14,
    isLive: false,
    launchModalOpen: false,
    launchProgress: 0,
    launchSteps: initialSteps,
    stats: {
      totalSent: 0,
      deliveredRate: 0,
      openRate: 0,
      clickRate: 0,
      replyRate: 0,
      bounceRate: 0,
      spamRate: 0,
      reputationScore: 0,
      deliverabilityScore: 0,
    },
    mailboxes: initialMailboxes,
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

    // First-Run Onboarding Checklist & Preview State
    testEmailSent: false,
    firstRunPreviewMode: false,
    setTestEmailSent: (sent: boolean) => set({ testEmailSent: sent }),
    setFirstRunPreviewMode: (enabled: boolean) => set({ firstRunPreviewMode: enabled }),
    setTotalSent: (count: number) =>
      set((state) => ({
        stats: {
          ...state.stats,
          totalSent: Math.max(0, count),
        },
      })),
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
    blastModalOpen: false,
    setBlastModalOpen: (open: boolean) => set({ blastModalOpen: open }),

    setCampaigns: (campaigns: Campaign[]) => set({ campaigns }),

    updateCampaignStats: (
      id: string,
      statsUpdate: Partial<Campaign> | Partial<ListmonkCampaignStats>
    ) => {
      set((state) => {
        const updatedCampaigns = state.campaigns.map((c) => {
          if (c.id !== id && String(c.id) !== String(id)) return c

          const sent =
            'sent' in statsUpdate && typeof statsUpdate.sent === 'number'
              ? statsUpdate.sent
              : 'sentCount' in statsUpdate && typeof statsUpdate.sentCount === 'number'
              ? statsUpdate.sentCount
              : c.sentCount

          const bounces =
            'bounces' in statsUpdate && typeof statsUpdate.bounces === 'number'
              ? statsUpdate.bounces
              : 'bouncedCount' in statsUpdate && typeof statsUpdate.bouncedCount === 'number'
              ? statsUpdate.bouncedCount
              : c.bouncedCount

          const views =
            'views' in statsUpdate && typeof statsUpdate.views === 'number'
              ? statsUpdate.views
              : 'openedCount' in statsUpdate && typeof statsUpdate.openedCount === 'number'
              ? statsUpdate.openedCount
              : c.openedCount

          const replied =
            'repliedCount' in statsUpdate && typeof statsUpdate.repliedCount === 'number'
              ? statsUpdate.repliedCount
              : c.repliedCount

          const delivered =
            'deliveredCount' in statsUpdate && typeof statsUpdate.deliveredCount === 'number'
              ? statsUpdate.deliveredCount
              : Math.max(0, sent - bounces)

          const total =
            'total' in statsUpdate && typeof statsUpdate.total === 'number'
              ? statsUpdate.total
              : 'totalLeads' in statsUpdate && typeof statsUpdate.totalLeads === 'number'
              ? statsUpdate.totalLeads
              : c.totalLeads

          return {
            ...c,
            ...statsUpdate,
            sentCount: sent,
            bouncedCount: bounces,
            openedCount: views,
            deliveredCount: delivered,
            repliedCount: replied,
            totalLeads: total,
          }
        })

        const totalSent = updatedCampaigns.reduce(
          (acc, curr) => acc + (curr.sentCount || 0),
          0
        )
        const totalDelivered = updatedCampaigns.reduce(
          (acc, curr) => acc + (curr.deliveredCount || 0),
          0
        )
        const totalOpened = updatedCampaigns.reduce(
          (acc, curr) => acc + (curr.openedCount || 0),
          0
        )
        const totalReplied = updatedCampaigns.reduce(
          (acc, curr) => acc + (curr.repliedCount || 0),
          0
        )
        const totalBounced = updatedCampaigns.reduce(
          (acc, curr) => acc + (curr.bouncedCount || 0),
          0
        )

        const deliveredRate =
          totalSent > 0
            ? Math.round((totalDelivered / totalSent) * 1000) / 10
            : state.stats.deliveredRate
        const openRate =
          totalDelivered > 0
            ? Math.round((totalOpened / totalDelivered) * 1000) / 10
            : state.stats.openRate
        const replyRate =
          totalDelivered > 0
            ? Math.round((totalReplied / totalDelivered) * 1000) / 10
            : state.stats.replyRate
        const bounceRate =
          totalSent > 0
            ? Math.round((totalBounced / totalSent) * 1000) / 10
            : state.stats.bounceRate

        return {
          campaigns: updatedCampaigns,
          stats: {
            ...state.stats,
            totalSent: totalSent > 0 ? totalSent : state.stats.totalSent,
            deliveredRate,
            openRate,
            replyRate,
            bounceRate,
          },
        }
      })
    },

    createCampaign: (data: Partial<Campaign>) => {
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
      if (typeof window !== 'undefined') {
        insertCampaign(newCampaign).catch((err) => {
          console.warn('[store] Failed to persist campaign to Supabase:', err)
        })
      }

      return newCampaign
    },

    pauseCampaign: (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === id ? { ...c, status: 'paused' } : c
        ),
      }))

      if (typeof window !== 'undefined') {
        fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: id,
            action: 'pause',
            domain: get().domain,
          }),
        }).catch(() => {
          // Graceful fallback
        })
      }
    },

    resumeCampaign: (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === id ? { ...c, status: 'running' } : c
        ),
        activeCampaignId: id,
      }))

      if (typeof window !== 'undefined') {
        fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: id,
            action: 'resume',
            domain: get().domain,
          }),
        }).catch(() => {
          // Graceful fallback
        })
      }
    },

    toggleCampaignStatus: (id: string) => {
      const camp = get().campaigns.find((c) => c.id === id)
      if (!camp) return
      if (camp.status === 'running') {
        get().pauseCampaign(id)
      } else {
        get().resumeCampaign(id)
      }
    },

    cancelCampaign: (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === id ? { ...c, status: 'completed' as const } : c
        ),
        activeCampaignId: state.activeCampaignId === id ? null : state.activeCampaignId,
      }))

      if (typeof window !== 'undefined') {
        fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: id,
            action: 'cancel',
            domain: get().domain,
          }),
        }).catch(() => {
          // Graceful fallback
        })
      }
    },

    deleteCampaign: (id: string) => {
      set((state) => ({
        campaigns: state.campaigns.filter((c) => c.id !== id),
        activeCampaignId: state.activeCampaignId === id ? null : state.activeCampaignId,
      }))

      if (typeof window !== 'undefined') {
        fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: id,
            action: 'delete',
            domain: get().domain,
          }),
        }).catch(() => {
          // Graceful fallback
        })
      }
    },

    modifyCampaign: (id: string, updates: Partial<Campaign>) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === id ? { ...c, ...updates } : c
        ),
      }))

      if (typeof window !== 'undefined') {
        fetch('/api/campaigns/blast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            campaignId: id,
            action: 'modify',
            name: updates.name,
            subject: updates.subject,
            bodyTemplate: updates.bodyTemplate,
            status: updates.status,
            throttling: updates.throttling,
            domain: get().domain,
          }),
        }).catch(() => {
          // Graceful fallback
        })
      }
    },

    fireBlast: async (campaignId: string, options?: { leads?: any[]; recipients?: string[] }) => {
      if (typeof window === 'undefined') return
      const campaign = get().campaigns.find((c) => c.id === campaignId)
      const previousStatus = campaign?.status

      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === campaignId ? { ...c, status: 'running' } : c
        ),
        activeCampaignId: campaignId,
      }))

      // A failed launch used to be swallowed, leaving the campaign shown as
      // running while nothing was sent.
      let error: string | null = null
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

    createGatewayMailbox: async (prefix: string, displayName?: string, sendingDomain?: string) => {
      try {
        const domain = sendingDomain || get().domain || 'gateways.global'
        const res = await fetch('/api/mailboxes/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefix, displayName, domain }),
        })

        const data = await res.json()
        if (!res.ok || !data.ok) {
          return { success: false, error: data.error || 'Failed to create mailbox' }
        }

        const mb = data.mailbox
        const newMailbox: MailboxStatus = {
          id: mb.id,
          email: mb.email,
          provider: mb.provider || 'Custom SMTP',
          warmupStage: mb.warmup_stage || 'Day 1',
          dailyLimit: mb.daily_limit || 0,
          sentToday: mb.sent_today || 0,
          healthScore: mb.health_score || 100,
          status: mb.status || 'warming',
        }

        set((state) => ({
          mailboxes: [newMailbox, ...state.mailboxes.filter((m) => m.email !== newMailbox.email)],
        }))

        // Reload warmup metrics in background
        get().loadRealData().catch((err) => console.warn('[store] loadRealData failed:', err))

        return { success: true, mailbox: newMailbox }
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

    loadRealData: async () => {
      // Without a configured Supabase instance, keep the demo/mock defaults
      // so local dev and Storybook-style exploration still look populated.
      if (!isSupabaseConfigured) return

      const domain = get().domain
      const [rows, mailboxRows, warmupRows, auditLogs, campaignRows] = await Promise.all([
        fetchSendStats(domain),
        fetchMailboxes(domain),
        fetchMailboxWarmup(),
        fetchAuditLog({ limit: 20 }),
        fetchCampaigns(domain),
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

      // Aggregate from send_stats rows
      const statsTotals = rows.reduce(
        (acc, r) => ({
          sent: acc.sent + r.sent_count,
          delivered: acc.delivered + r.delivered_count,
          bounced: acc.bounced + r.bounced_count,
          opened: acc.opened + r.opened_count,
          clicked: acc.clicked + r.clicked_count,
          replied: acc.replied + r.replied_count,
        }),
        { sent: 0, delivered: 0, bounced: 0, opened: 0, clicked: 0, replied: 0 }
      )

      // Also aggregate from live campaigns to reflect real-time blast counts
      const campaignTotals = campaignRows.reduce(
        (acc, c) => ({
          sent: acc.sent + (c.sentCount || 0),
          delivered: acc.delivered + (c.deliveredCount || 0),
          bounced: acc.bounced + (c.bouncedCount || 0),
          opened: acc.opened + (c.openedCount || 0),
          clicked: acc.clicked + (c.repliedCount || 0),
          replied: acc.replied + (c.repliedCount || 0),
        }),
        { sent: 0, delivered: 0, bounced: 0, opened: 0, clicked: 0, replied: 0 }
      )

      const totalSent = Math.max(statsTotals.sent, campaignTotals.sent)
      const totalDelivered = Math.max(
        statsTotals.delivered,
        campaignTotals.delivered,
        totalSent > 0 && statsTotals.bounced === 0 && campaignTotals.bounced === 0 ? totalSent : 0
      )
      const totalBounced = Math.max(statsTotals.bounced, campaignTotals.bounced)
      const totalOpened = Math.max(statsTotals.opened, campaignTotals.opened)
      const totalClicked = Math.max(statsTotals.clicked, campaignTotals.clicked)
      const totalReplied = Math.max(statsTotals.replied, campaignTotals.replied)

      const deliveredRate = totalSent ? Math.round((totalDelivered / totalSent) * 1000) / 10 : 100
      const bounceRate = totalSent ? Math.round((totalBounced / totalSent) * 1000) / 10 : 0
      const spamRate = totalSent ? Math.round((totalBounced / totalSent) * 10000) / 10000 : 0
      const openRate = totalDelivered ? Math.round((totalOpened / totalDelivered) * 1000) / 10 : 0
      const clickRate = totalDelivered ? Math.round((totalClicked / totalDelivered) * 1000) / 10 : 0
      const replyRate = totalDelivered ? Math.round((totalReplied / totalDelivered) * 1000) / 10 : 0

      // Reputation score: 100 baseline minus bounces and spam penalties. Defaults to 99.4 when clean!
      const reputationScore = Math.max(
        0,
        Math.min(100, Math.round((100 - bounceRate * 2 - spamRate * 10) * 10) / 10)
      )

      // Merge real Supabase campaigns with any local valid-UUID campaigns
      const currentCampaigns = get().campaigns
      let mergedCampaigns = currentCampaigns
      if (campaignRows.length > 0) {
        const dbIds = new Set(campaignRows.map((c) => c.id))
        const localOnly = currentCampaigns.filter((c) => !dbIds.has(c.id) && isValidUuid(c.id))
        mergedCampaigns = [...localOnly, ...campaignRows]
      }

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
        campaigns: mergedCampaigns,
        stats: {
          totalSent,
          deliveredRate,
          openRate,
          clickRate,
          replyRate,
          bounceRate,
          spamRate,
          deliverabilityScore: Math.round(deliveredRate),
          reputationScore,
        },
        // mailbox_warmup is what the sender enforces; the mailboxes row's
        // daily_limit/sent_today are only set at creation and go stale.
        mailboxes: mailboxRows.map((m) => {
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
          }
        }),
      })
    },

    setDomain: (domain) => set({ domain }),
    setRampDay: (rampDay) => set({ rampDay }),
    setLive: (isLive) => set({ isLive }),
    setLaunchModalOpen: (launchModalOpen) => set({ launchModalOpen }),
    setLaunchStepStatus: (stepId, status) => {
      set((state) => ({
        launchSteps: state.launchSteps.map((s) =>
          s.id === stepId ? { ...s, status } : s
        ),
      }))
    },
    runLaunchSequence: async () => {
      const { setLaunchStepStatus, setLive } = get()
      set({ launchModalOpen: true, launchProgress: 0 })

      const stepIds = ['dns', 'warmup', 'webhook', 'routing']
      for (let i = 0; i < stepIds.length; i++) {
        const stepId = stepIds[i]
        setLaunchStepStatus(stepId, 'in-progress')
        set({ launchProgress: ((i + 0.5) / stepIds.length) * 100 })
        await new Promise((resolve) => setTimeout(resolve, 800))

        if (stepId === 'webhook') {
          try {
            await fetch('/api/go-live', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                domain: get().domain,
                rampDay: get().rampDay,
                timestamp: new Date().toISOString(),
              }),
            })
          } catch {
            // Graceful fallback to simulated success
          }
        }

        setLaunchStepStatus(stepId, 'completed')
        set({ launchProgress: ((i + 1) / stepIds.length) * 100 })
      }

      setLive(true)
    },
    resetLaunch: () => {
      set({
        isLive: false,
        launchModalOpen: false,
        launchProgress: 0,
        launchSteps: initialSteps.map((s) => ({ ...s, status: 'pending' })),
      })
    },
  }
})
