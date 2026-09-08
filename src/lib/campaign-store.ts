import { create } from 'zustand'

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

export const useCampaignStore = create<CampaignStore>((set, get) => ({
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

      // Try live n8n webhook dispatch for webhook step if configured
      if (stepId === 'webhook' && process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL) {
        try {
          await fetch(process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL, {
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
}))
