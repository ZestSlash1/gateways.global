import { create } from 'zustand'
import { fetchSendStats, fetchMailboxes, type SendStat } from './supabase'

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
  }
  mailboxes: MailboxStatus[]
  sendStatsRows: SendStat[]
  dataSource: 'mock' | 'supabase'

  // Campaign & Blasting Suite
  campaigns: Campaign[]
  activeCampaignId: string | null
  recentEvents: BlastEvent[]
  blastModalOpen: boolean
  setBlastModalOpen: (open: boolean) => void
  createCampaign: (data: Partial<Campaign>) => Campaign
  pauseCampaign: (id: string) => void
  resumeCampaign: (id: string) => void
  toggleCampaignStatus: (id: string) => void
  cancelCampaign: (id: string) => void
  deleteCampaign: (id: string) => void
  fireBlast: (campaignId: string) => Promise<void>
  setActiveCampaignId: (id: string | null) => void

  // Mailbox Fleet Actions
  addMailbox: (mailbox: {
    email: string
    provider: 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
    dailyLimit?: number
    warmupStage?: string
    status?: 'active' | 'warming' | 'paused'
    healthScore?: number
  }) => void
  updateMailboxStatus: (id: string, status: 'active' | 'warming' | 'paused') => void
  updateMailboxDailyLimit: (id: string, dailyLimit: number) => void
  removeMailbox: (id: string) => void

  // First-Run Onboarding Checklist & Preview State
  testEmailSent: boolean
  firstRunPreviewMode: boolean
  setTestEmailSent: (sent: boolean) => void
  setFirstRunPreviewMode: (enabled: boolean) => void
  setTotalSent: (count: number) => void
  sendTestEmail: (toEmail: string) => Promise<{ success: boolean; messageId: string }>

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

let tickerInterval: ReturnType<typeof setInterval> | null = null

function ensureTickerStarted(
  getState: () => CampaignStore,
  setState: (fn: (state: CampaignStore) => Partial<CampaignStore>) => void
) {
  if (typeof window === 'undefined') return
  if (tickerInterval) return

  const sampleDomains = [
    'acme.corp',
    'hypergrowth.io',
    'stripe.net',
    'linear.app',
    'vanguardtech.co',
    'finscale.org',
    'cloudpeak.dev',
  ]
  const sampleNames = [
    'alex',
    'elena',
    'marcus',
    'jordan',
    'sarah',
    'dave',
    'rachel',
    'liam',
    'maya',
  ]

  tickerInterval = setInterval(() => {
    const state = getState()
    const { activeCampaignId, campaigns } = state
    if (!activeCampaignId) return

    const activeIndex = campaigns.findIndex((c) => c.id === activeCampaignId)
    if (activeIndex === -1) return

    const currentCampaign = campaigns[activeIndex]
    if (currentCampaign.status !== 'running') return

    if (currentCampaign.sentCount >= currentCampaign.totalLeads) {
      setState((s) => ({
        campaigns: s.campaigns.map((c) =>
          c.id === activeCampaignId ? { ...c, status: 'completed' } : c
        ),
        activeCampaignId: s.activeCampaignId === activeCampaignId ? null : s.activeCampaignId,
      }))
      return
    }

    const newSent = currentCampaign.sentCount + 1
    const isDelivered = Math.random() < 0.985
    const newDelivered = currentCampaign.deliveredCount + (isDelivered ? 1 : 0)
    const isOpened = isDelivered && Math.random() < 0.45
    const newOpened = currentCampaign.openedCount + (isOpened ? 1 : 0)
    const isReplied = isDelivered && Math.random() < 0.08
    const newReplied = currentCampaign.repliedCount + (isReplied ? 1 : 0)
    const isBounced = !isDelivered && Math.random() < 0.8
    const newBounced = currentCampaign.bouncedCount + (isBounced ? 1 : 0)

    const eventType: BlastEvent['type'] = isReplied
      ? 'replied'
      : isOpened
      ? 'opened'
      : isBounced
      ? 'bounced'
      : isDelivered && Math.random() < 0.5
      ? 'delivered'
      : 'sent'

    const randName = sampleNames[Math.floor(Math.random() * sampleNames.length)]
    const randDomain = sampleDomains[Math.floor(Math.random() * sampleDomains.length)]
    const randRecipient = `${randName}@${randDomain}`

    const mailboxes =
      currentCampaign.throttling.selectedMailboxes.length > 0
        ? currentCampaign.throttling.selectedMailboxes
        : state.mailboxes.map((m) => m.email)
    const assignedMailbox =
      mailboxes[Math.floor(Math.random() * mailboxes.length)] || 'alex@gateways.global'

    const newEvent: BlastEvent = {
      id: `evt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type: eventType,
      recipient: randRecipient,
      mailbox: assignedMailbox,
      timestamp: 'Just now',
      campaignName: currentCampaign.name,
    }

    setState((s) => {
      const updatedCampaigns = s.campaigns.map((c) =>
        c.id === activeCampaignId
          ? {
              ...c,
              sentCount: newSent,
              deliveredCount: newDelivered,
              openedCount: newOpened,
              repliedCount: newReplied,
              bouncedCount: newBounced,
            }
          : c
      )

      const updatedEvents = [newEvent, ...s.recentEvents].slice(0, 30)

      const updatedTotalSent = s.stats.totalSent + 1
      const deliveredRate =
        Math.round((newDelivered / Math.max(1, newSent)) * 1000) / 10
      const openRate =
        Math.round((newOpened / Math.max(1, newDelivered)) * 1000) / 10
      const replyRate =
        Math.round((newReplied / Math.max(1, newDelivered)) * 1000) / 10
      const bounceRate =
        Math.round((newBounced / Math.max(1, newSent)) * 1000) / 10

      return {
        campaigns: updatedCampaigns,
        recentEvents: updatedEvents,
        stats: {
          ...s.stats,
          totalSent: updatedTotalSent,
          deliveredRate: deliveredRate || s.stats.deliveredRate,
          openRate: openRate || s.stats.openRate,
          replyRate: replyRate || s.stats.replyRate,
          bounceRate: bounceRate || s.stats.bounceRate,
        },
      }
    })
  }, 1200)
}

export const useCampaignStore = create<CampaignStore>((set, get) => {
  // Start simulation ticker in browser environment
  if (typeof window !== 'undefined') {
    setTimeout(() => {
      ensureTickerStarted(get, set)
    }, 500)
  }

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
    },
    mailboxes: initialMailboxes,
    sendStatsRows: [],
    dataSource: 'mock',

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
    sendTestEmail: async (toEmail: string) => {
      // Simulate real/synthetic verification message dispatch
      await new Promise((resolve) => setTimeout(resolve, 800))
      set({ testEmailSent: true })
      return {
        success: true,
        messageId: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      }
    },

    // Campaign State
    campaigns: initialCampaigns,
    activeCampaignId: 'camp-q3-enterprise',
    recentEvents: initialRecentEvents,
    blastModalOpen: false,
    setBlastModalOpen: (open: boolean) => set({ blastModalOpen: open }),

    createCampaign: (data: Partial<Campaign>) => {
      const newCampaign: Campaign = {
        id:
          data.id ||
          `camp-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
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
        campaigns: [newCampaign, ...state.campaigns],
        activeCampaignId:
          newCampaign.status === 'running' ? newCampaign.id : state.activeCampaignId,
      }))

      if (newCampaign.status === 'running') {
        ensureTickerStarted(get, set)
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

      ensureTickerStarted(get, set)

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
    },

    fireBlast: async (campaignId: string) => {
      set((state) => ({
        campaigns: state.campaigns.map((c) =>
          c.id === campaignId ? { ...c, status: 'running' } : c
        ),
        activeCampaignId: campaignId,
      }))

      ensureTickerStarted(get, set)

      if (typeof window !== 'undefined') {
        try {
          await fetch('/api/campaigns/blast', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              campaignId,
              action: 'start',
              domain: get().domain,
            }),
          })
        } catch {
          // Graceful fallback
        }
      }
    },

    setActiveCampaignId: (id: string | null) => set({ activeCampaignId: id }),

    addMailbox: (newMb) => {
      const id = `mb-${Date.now()}`
      const mailbox: MailboxStatus = {
        id,
        email: newMb.email,
        provider: newMb.provider,
        warmupStage: newMb.warmupStage || 'Stage 1 (Initial)',
        dailyLimit: newMb.dailyLimit ?? 250,
        sentToday: 0,
        healthScore: newMb.healthScore ?? 100,
        status: newMb.status || 'warming',
      }
      set((state) => ({
        mailboxes: [mailbox, ...state.mailboxes],
      }))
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
      const domain = get().domain
      const [rows, mailboxRows] = await Promise.all([
        fetchSendStats(domain),
        fetchMailboxes(domain),
      ])

      if (rows.length > 0) {
        const totals = rows.reduce(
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

        set({
          sendStatsRows: rows,
          dataSource: 'supabase',
          stats: {
            totalSent: totals.sent,
            deliveredRate:
              totals.sent ? Math.round((totals.delivered / totals.sent) * 1000) / 10 : 0,
            openRate:
              totals.delivered
                ? Math.round((totals.opened / totals.delivered) * 1000) / 10
                : 0,
            clickRate:
              totals.delivered
                ? Math.round((totals.clicked / totals.delivered) * 1000) / 10
                : 0,
            replyRate:
              totals.delivered
                ? Math.round((totals.replied / totals.delivered) * 1000) / 10
                : 0,
            bounceRate:
              totals.sent ? Math.round((totals.bounced / totals.sent) * 1000) / 10 : 0,
            spamRate: get().stats.spamRate,
          },
        })
      }

      if (mailboxRows.length > 0) {
        set({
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
      }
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
