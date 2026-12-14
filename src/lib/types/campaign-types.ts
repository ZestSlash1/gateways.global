/**
 * Types and interfaces for the Dispatch Callback-Centric Email Studio
 * and 4-Step Campaign Creator Wizard.
 */

export type EmailBlockType =
  | 'headline'
  | 'text'
  | 'callback-phone'
  | 'value-props'
  | 'button'
  | 'image'
  | 'divider'
  | 'sign-off'
  | 'html'

export interface CallbackPhoneSettings {
  phoneNumber: string
  displayFormattedNumber: string
  callCtaText: string
  hoursType: 'us-est' | 'custom' | 'always-open'
  hoursText: string
  isLiveNow: boolean
  qrCodeEnabled: boolean
  qrCodeCaption?: string
  smsFallbackEnabled: boolean
  smsKeyword?: string
  smsInstruction?: string
  styleTheme: 'dark-behance' | 'ocean-blue' | 'emerald-minimal' | 'glass-purple'
  accentColor?: string
}

export interface EmailBlock {
  id: string
  type: EmailBlockType
  title?: string
  content: string
  enabled: boolean
  order: number
  settings?: {
    alignment?: 'left' | 'center' | 'right'
    fontSize?: 'sm' | 'base' | 'lg' | 'xl' | '2xl'
    fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold'
    textColor?: string
    backgroundColor?: string
    buttonUrl?: string
    buttonText?: string
    imageUrl?: string
    imageAlt?: string
    valueProps?: Array<{ icon?: string; title: string; desc: string }>
    callbackPhone?: CallbackPhoneSettings
    signOffName?: string
    signOffTitle?: string
    signOffCompany?: string
  }
}

export interface SpintaxVariation {
  id: string
  original: string
  variations: string[]
  selected?: string
}

export type CampaignType =
  | 'inbound-callback'
  | 'high-volume-blast'
  | 'enterprise-leadgen'
  | 'newsletter'

export interface CampaignAudienceSegment {
  id: string
  name: string
  description: string
  estimatedCount: number
  badge?: string
}

export interface CampaignThrottlingSettings {
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
  selectedMailboxes: string[]
  /** Embed an open-tracking pixel. Off by default: the pixel itself is a spam-filter signal. */
  trackOpens?: boolean
}

export interface CampaignWizardData {
  // Step 1: Type & Basics
  campaignType: CampaignType
  campaignName: string
  campaignGoal: string

  // Step 2: Audience
  targetSegment: string
  rawCsv: string
  csvFileName?: string
  leadCount: number
  leads: Array<Record<string, string>>
  headers: string[]
  suppressedCount: number
  sendableEmails: string[]

  // Step 3: Content Studio
  subject: string
  previewText?: string
  blocks: EmailBlock[]
  rawHtml: string
  rawMarkdown: string
  activeEditorMode: 'blocks' | 'code' | 'ai'
  previewDevice: 'desktop' | 'mobile'
  callbackPhoneSettings: CallbackPhoneSettings

  // Step 4: Throttling & Schedule
  throttling: CampaignThrottlingSettings
  scheduleType: 'now' | 'scheduled'
  scheduledDate: string
  scheduledTime: string
  testEmailRecipient?: string
}

export interface AiCopilotRequest {
  prompt?: string
  mode: 'generate' | 'rewrite' | 'spintax' | 'callback-cta'
  model?: string
  company?: string
  targetAudience?: string
  currentCopy?: string
  callbackNumber?: string
}

export interface AiCopilotResponse {
  success: boolean
  source: 'ollama'
  model: string
  mode: string
  text: string
  offlineNotice?: string
  suggestions?: string[]
  spintaxPreview?: string
}
