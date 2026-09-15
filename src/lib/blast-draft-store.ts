import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { ParsedLeadsResult } from './blast-utils'
export interface SuppressedRecipient {
  email: string
  reason: string
}

export interface BlastDraftState {
  currentStep: 1 | 2 | 3 | 4
  campaignName: string
  rawCsv: string
  parsedData: ParsedLeadsResult
  sendableEmails: string[]
  suppressedRecipients: SuppressedRecipient[]
  subject: string
  bodyTemplate: string
  selectedMailboxes: string[]
  scheduledDate: string
  windowStart: string
  windowEnd: string
  minDelaySeconds: number
  maxDelaySeconds: number
  rampOverrideActive: boolean
  rampOverrideCap: number | null

  // Actions
  setCurrentStep: (step: 1 | 2 | 3 | 4) => void
  setCampaignName: (name: string) => void
  setRawCsv: (csv: string) => void
  setParsedData: (data: ParsedLeadsResult) => void
  setSuppressionResults: (sendable: string[], suppressed: SuppressedRecipient[]) => void
  setSubject: (subject: string) => void
  setBodyTemplate: (body: string) => void
  setSelectedMailboxes: (mailboxes: string[]) => void
  setScheduledDate: (date: string) => void
  setSendingWindow: (start: string, end: string) => void
  setDelayJitter: (min: number, max: number) => void
  setRampOverride: (active: boolean, cap?: number | null) => void
  resetDraft: () => void
}

export const INITIAL_DRAFT_STATE = {
  currentStep: 1 as const,
  campaignName: 'Q3 Enterprise Outbound Blast',
  rawCsv: '',
  parsedData: {
    headers: [],
    leads: [],
    invalidCount: 0,
  } as ParsedLeadsResult,
  sendableEmails: [] as string[],
  suppressedRecipients: [] as SuppressedRecipient[],
  subject: '{Quick question|Touching base regarding} {{company}} deliverability',
  bodyTemplate: 'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nBest,\nAlex',
  selectedMailboxes: [] as string[],
  scheduledDate: '',
  windowStart: '09:00',
  windowEnd: '17:00',
  minDelaySeconds: 20,
  maxDelaySeconds: 45,
  rampOverrideActive: false,
  rampOverrideCap: null as number | null,
}

export const useBlastDraftStore = create<BlastDraftState>()(
  persist(
    (set) => ({
      ...INITIAL_DRAFT_STATE,

      setCurrentStep: (step) => set({ currentStep: step }),
      setCampaignName: (campaignName) => set({ campaignName }),
      setRawCsv: (rawCsv) => set({ rawCsv }),
      setParsedData: (parsedData) => set({ parsedData }),
      setSuppressionResults: (sendableEmails, suppressedRecipients) =>
        set({ sendableEmails, suppressedRecipients }),
      setSubject: (subject) => set({ subject }),
      setBodyTemplate: (bodyTemplate) => set({ bodyTemplate }),
      setSelectedMailboxes: (selectedMailboxes) => set({ selectedMailboxes }),
      setScheduledDate: (scheduledDate) => set({ scheduledDate }),
      setSendingWindow: (windowStart, windowEnd) => set({ windowStart, windowEnd }),
      setDelayJitter: (minDelaySeconds, maxDelaySeconds) =>
        set({ minDelaySeconds, maxDelaySeconds }),
      setRampOverride: (rampOverrideActive, rampOverrideCap = null) =>
        set({ rampOverrideActive, rampOverrideCap }),
      resetDraft: () => set({ ...INITIAL_DRAFT_STATE }),
    }),
    {
      name: 'conduit_blast_draft',
      storage: createJSONStorage(() => (typeof window !== 'undefined' ? localStorage : {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      })),
    }
  )
)
