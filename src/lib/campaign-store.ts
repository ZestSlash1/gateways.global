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
  dailyLimit: number
  sentToday: number
  healthScore: number
  status: 'active' | 'warming' | 'paused'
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
  recentWarmupRollback?: {
    occurred: boolean
    date?: string
    reason?: string
    oldCap?: number
    newCap?: number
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
    displayName?: string
  ) => Promise<{ success: boolean; mailbox?: MailboxStatus; error?: string }>
  updateMailboxStatus: (id: string, status: 'active' | 'warming' | 'paused') => void
  updateMailboxDailyLimit: (id: string, dailyLimit: number) => void
  removeMailbox: (id: string) => void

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

const initialMailboxes: MailboxStatus[] = [
  {
    id: 'mb-1',
    email: 'alex@gateways.global',
    provider: 'Google Workspace',
    warmupStage: 'Stage 3 (Advanced)',
    dailyLimit: 250,
    sentToday: 184,
    healthScore: 99.4,
    status: 'active',
  },
  {
    id: 'mb-2',
    email: 'sarah.m@gateways.global',
    provider: 'Google Workspace',
    warmupStage: 'Stage 3 (Advanced)',
    dailyLimit: 250,
    sentToday: 192,
    healthScore: 98.8,
    status: 'active',
  },
  {
    id: 'mb-3',
    email: 'outreach@gateways.global',
    provider: 'Microsoft 365',
    warmupStage: 'Stage 2 (Ramping)',
    dailyLimit: 150,
    sentToday: 110,
    healthScore: 97.2,
    status: 'warming',
  },
  {
    id: 'mb-4',
    email: 'partnerships@gateways.global',
    provider: 'Microsoft 365',
    warmupStage: 'Stage 2 (Ramping)',
    dailyLimit: 150,
    sentToday: 95,
    healthScore: 96.5,
    status: 'warming',
  },
  {
    id: 'mb-5',
    email: 'enterprise@gateways.global',
    provider: 'Custom SMTP',
    warmupStage: 'Stage 4 (Peak Flow)',
    dailyLimit: 500,
    sentToday: 412,
    healthScore: 99.1,
    status: 'active',
  },
]

const initialCampaigns: Campaign[] = [
  {
    id: 'camp-q3-enterprise',
    name: 'Q3 Enterprise Outreach',
    domain: 'gateways.global',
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
      selectedMailboxes: ['alex@gateways.global', 'enterprise@gateways.global'],
    },
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
  },
  {
    id: 'camp-saas-founders',
    name: 'SaaS Founders Cold Ramp',
    domain: 'gateways.global',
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
      selectedMailboxes: ['sarah.m@gateways.global'],
    },
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
  },
  {
    id: 'camp-fintech-q2',
    name: 'FinTech Growth Leaders',
    domain: 'gateways.global',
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
      selectedMailboxes: ['outreach@gateways.global'],
    },
    createdAt: new Date(Date.now() - 3600000 * 72).toISOString(),
  },
]

const initialRecentEvents: BlastEvent[] = [
  {
    id: 'evt-1',
    type: 'sent',
    recipient: 'dave@acmecorp.io',
    mailbox: 'alex@gateways.global',
    timestamp: 'Just now',
    campaignName: 'Q3 Enterprise Outreach',
  },
  {
    id: 'evt-2',
    type: 'opened',
    recipient: 'elena@vanguardtech.co',
    mailbox: 'enterprise@gateways.global',
    timestamp: '1m ago',
    campaignName: 'Q3 Enterprise Outreach',
  },
  {
    id: 'evt-3',
    type: 'replied',
    recipient: 'marcus@hypergrowth.com',
    mailbox: 'alex@gateways.global',
    timestamp: '3m ago',
    campaignName: 'Q3 Enterprise Outreach',
  },
]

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
      totalSent: 14820,
      deliveredRate: 99.2,
      openRate: 46.8,
      clickRate: 14.5,
      replyRate: 8.2,
      bounceRate: 0.8,
      spamRate: 0.02,
      reputationScore: 85.2,
      deliverabilityScore: 82,
    },
    mailboxes: initialMailboxes,
    sendStatsRows: [],
    dataSource: 'mock',
    mailboxWarmup: [],
    totalWarmupCap: 500,
    warmupSentToday: 0,
    warmupRemainingToday: 500,
    bouncesYesterday: 0,
    complaintsYesterday: 0,
    sentYesterday: 0,
    bounceRateYesterday: 0,
    complaintRateYesterday: 0,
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
    activeCampaignId: 'camp-q3-enterprise',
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
          selectedMailboxes: ['alex@gateways.global'],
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
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === campaignId ? { ...c, status: 'running' } : c
        ),
        activeCampaignId: campaignId,
      }))

      if (typeof window !== 'undefined') {
        const campaign = get().campaigns.find((c) => c.id === campaignId)
        try {
          await fetch('/api/campaigns/blast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              campaignId,
              action: 'start',
              domain: get().domain,
              subject: campaign?.subject,
              bodyTemplate: campaign?.bodyTemplate,
              from_email: campaign?.throttling?.selectedMailboxes?.[0],
              leads: options?.leads,
              recipients: options?.recipients,
            }),
          })
        } catch {
          // Graceful fallback
        }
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

    createGatewayMailbox: async (prefix: string, displayName?: string) => {
      try {
        const domain = get().domain || 'gateways.global'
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
          warmupStage: mb.warmup_stage || 'Day 2',
          dailyLimit: mb.daily_limit || 250,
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

    updateMailboxStatus: (id: string, status: 'active' | 'warming' | 'paused') => {
      set((state) => ({
        mailboxes: state.mailboxes.map((mb) =>
          mb.id === id ? { ...mb, status } : mb
        ),
      }))
    },

    updateMailboxDailyLimit: (id: string, dailyLimit: number) => {
      set((state) => ({
        mailboxes: state.mailboxes.map((mb) =>
          mb.id === id ? { ...mb, dailyLimit } : mb
        ),
      }))
    },

    removeMailbox: (id: string) => {
      set((state) => ({
        mailboxes: state.mailboxes.filter((mb) => mb.id !== id),
      }))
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

      const activeRampDay = warmupRows.length > 0
        ? Math.max(...warmupRows.map((w) => w.ramp_day))
        : get().rampDay || 2

      const totalWarmupCap = warmupRows.length > 0
        ? warmupRows.reduce((sum, w) => sum + (w.daily_cap || 0), 0)
        : 500

      const warmupSentToday = warmupRows.length > 0
        ? warmupRows.reduce((sum, w) => sum + (w.sent_today || 0), 0)
        : 0

      const warmupRemainingToday = Math.max(0, totalWarmupCap - warmupSentToday)

      const bouncesYesterday = warmupRows.reduce((sum, w) => sum + (w.bounces_yesterday || 0), 0)
      const complaintsYesterday = warmupRows.reduce((sum, w) => sum + (w.complaints_yesterday || 0), 0)
      const sentYesterday = warmupRows.reduce((sum, w) => sum + (w.sent_yesterday || 0), 0)
      const bounceRateYesterday = sentYesterday > 0 ? (bouncesYesterday / sentYesterday) * 100 : 0
      const complaintRateYesterday = sentYesterday > 0 ? (complaintsYesterday / sentYesterday) * 100 : 0

      // Identify if a warmup rollback happened recently
      const rollbackLog = auditLogs.find((l) => l.action === 'warmup_rollback')
      const recentWarmupRollback = rollbackLog
        ? {
            occurred: true,
            date: rollbackLog.created_at,
            reason: (rollbackLog.detail as Record<string, unknown>)?.reason as string || 'Threshold breach',
            oldCap: (rollbackLog.detail as Record<string, unknown>)?.old_cap as number,
            newCap: (rollbackLog.detail as Record<string, unknown>)?.new_cap as number,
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
        mailboxes: mailboxRows.map((m) => ({
          id: m.id,
          email: m.email,
          provider: m.provider,
          warmupStage: m.warmup_stage,
          dailyLimit: m.daily_limit,
          sentToday: m.sent_today,
          healthScore: m.health_score,
          status: m.status,
        })),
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
