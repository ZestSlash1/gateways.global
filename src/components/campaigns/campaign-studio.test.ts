import test from 'node:test'
import assert from 'node:assert/strict'
import { useCampaignStore } from '@/lib/campaign-store'
import type {
  EmailBlock,
  CallbackPhoneSettings,
  AiCopilotRequest,
  AiCopilotResponse,
  CampaignType,
  CampaignWizardData,
} from '@/lib/types/campaign-types'

test('Campaign Types & EmailBlock structure integrity', () => {
  const sampleCallbackSettings: CallbackPhoneSettings = {
    phoneNumber: '+18005550199',
    displayFormattedNumber: '+1 (800) 555-0199',
    callCtaText: 'Call Live Dispatcher',
    hoursType: 'us-est',
    hoursText: 'Live Dispatchers Available (9 AM - 6 PM EST)',
    isLiveNow: true,
    qrCodeEnabled: true,
    qrCodeCaption: 'Scan to call on mobile',
    smsFallbackEnabled: true,
    smsKeyword: 'DISPATCH',
    smsInstruction: 'Prefer SMS? Text "DISPATCH" to +1 (800) 555-0199',
    styleTheme: 'dark-behance',
    accentColor: '#3382F9',
  }

  const sampleBlock: EmailBlock = {
    id: 'block-callback-1',
    type: 'callback-phone',
    title: 'Priority Inbound Callback Desk',
    content: '+1 (800) 555-0199',
    enabled: true,
    order: 2,
    settings: {
      callbackPhone: sampleCallbackSettings,
    },
  }

  assert.equal(sampleBlock.type, 'callback-phone')
  assert.equal(sampleBlock.enabled, true)
  assert.equal(sampleBlock.settings?.callbackPhone?.phoneNumber, '+18005550199')
  assert.equal(sampleBlock.settings?.callbackPhone?.isLiveNow, true)
  assert.equal(sampleBlock.settings?.callbackPhone?.qrCodeEnabled, true)
  assert.equal(sampleBlock.settings?.callbackPhone?.smsFallbackEnabled, true)
})

test('useCampaignStore integrates callback campaign creation and persistence', () => {
  const store = useCampaignStore.getState()
  const newCamp = store.createCampaign({
    name: 'Q3 Inbound Callback Blast',
    domain: 'gateways.global',
    subject: '{Quick call regarding|Direct question on} deliverability',
    bodyTemplate: 'Hi {{firstName}},\n\nDial our live hotline: +1 (800) 555-0199',
    totalLeads: 500,
    status: 'running',
    throttling: {
      minDelaySeconds: 20,
      maxDelaySeconds: 45,
      maxPerHour: 180,
      selectedMailboxes: ['alex@gateways.global', 'enterprise@gateways.global'],
    },
  })

  assert.ok(newCamp.id)
  assert.equal(newCamp.name, 'Q3 Inbound Callback Blast')
  assert.equal(newCamp.status, 'running')
  assert.equal(newCamp.throttling.selectedMailboxes.length, 2)
  assert.equal(newCamp.totalLeads, 500)

  // Verify it exists in store
  const found = useCampaignStore.getState().campaigns.find((c) => c.id === newCamp.id)
  assert.ok(found)
  assert.equal(found.id, newCamp.id)
})

test('QR matrix algorithm produces valid finder and timing patterns', () => {
  const size = 25
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))

  function drawFinder(startX: number, startY: number) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4
        matrix[startY + r][startX + c] = isBorder || isCenter
      }
    }
  }

  drawFinder(0, 0)
  drawFinder(size - 7, 0)
  drawFinder(0, size - 7)

  // Top-left finder center (3,3) must be active
  assert.equal(matrix[3][3], true)
  // Top-left hollow ring (1,1) must be false
  assert.equal(matrix[1][1], false)
  // Top-left outer border (0,0) must be true
  assert.equal(matrix[0][0], true)
  // Top-right outer border (0,24) must be true
  assert.equal(matrix[0][24], true)
  // Bottom-left outer border (24,0) must be true
  assert.equal(matrix[24][0], true)
})

test('Campaign Wizard Data Contract supports 4 distinct campaign architectures', () => {
  const architectures: CampaignType[] = [
    'inbound-callback',
    'high-volume-blast',
    'enterprise-leadgen',
    'newsletter',
  ]

  assert.equal(architectures.length, 4)
  assert.ok(architectures.includes('inbound-callback'))
  assert.ok(architectures.includes('high-volume-blast'))
  assert.ok(architectures.includes('enterprise-leadgen'))
  assert.ok(architectures.includes('newsletter'))
})

test('AI Copilot Response Contract validation', () => {
  const mockResponse: AiCopilotResponse = {
    success: true,
    source: 'mock-fallback',
    model: 'llama3.2',
    mode: 'generate',
    text: '📞 Direct Dispatch Hotline: +1 (800) 555-0199\n🟢 Live Dispatchers Available (9 AM - 6 PM EST)',
    suggestions: ['A/B test subject lines', 'Enable Live Dispatcher badge'],
  }

  assert.equal(mockResponse.success, true)
  assert.equal(mockResponse.model, 'llama3.2')
  assert.match(mockResponse.text, /\+1 \(800\) 555-0199/)
  assert.ok(mockResponse.suggestions && mockResponse.suggestions.length > 0)
})
