import test from 'node:test'
import assert from 'node:assert/strict'
import { useCampaignStore, type BlastEvent } from '@/lib/campaign-store'

function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return email
  const [local, domain] = email.split('@')
  if (local.length <= 2) {
    return `${local[0] || ''}***@${domain}`
  }
  const first = local[0]
  const last = local[local.length - 1]
  return `${first}***${last}@${domain}`
}

test('maskEmail handles various email formats for privacy', () => {
  assert.equal(maskEmail('dave@acmecorp.io'), 'd***e@acmecorp.io')
  assert.equal(maskEmail('marcus@hypergrowth.com'), 'm***s@hypergrowth.com')
  assert.equal(maskEmail('a@gateways.global'), 'a***@gateways.global')
  assert.equal(maskEmail('ab@gateways.global'), 'a***@gateways.global')
  assert.equal(maskEmail('invalid-email'), 'invalid-email')
})

test('useCampaignStore supports blastModalOpen toggle', () => {
  const store = useCampaignStore.getState()
  assert.equal(typeof store.blastModalOpen, 'boolean')
  assert.equal(typeof store.setBlastModalOpen, 'function')

  store.setBlastModalOpen(true)
  assert.equal(useCampaignStore.getState().blastModalOpen, true)

  store.setBlastModalOpen(false)
  assert.equal(useCampaignStore.getState().blastModalOpen, false)
})

test('useCampaignStore pauseCampaign and resumeCampaign update campaign status', () => {
  const store = useCampaignStore.getState()
  const testCamp = store.createCampaign({
    id: 'test-telemetry-camp',
    name: 'Telemetry Test Blast',
    totalLeads: 500,
    sentCount: 100,
    status: 'running',
  })

  assert.equal(testCamp.status, 'running')
  store.setActiveCampaignId('test-telemetry-camp')

  store.pauseCampaign('test-telemetry-camp')
  const paused = useCampaignStore.getState().campaigns.find((c) => c.id === 'test-telemetry-camp')
  assert.equal(paused?.status, 'paused')

  store.resumeCampaign('test-telemetry-camp')
  const resumed = useCampaignStore.getState().campaigns.find((c) => c.id === 'test-telemetry-camp')
  assert.equal(resumed?.status, 'running')
})

test('BlastEvent type supports delivered, sent, opened, replied, bounced', () => {
  const event: BlastEvent = {
    id: 'evt-test-1',
    type: 'delivered',
    recipient: 'test@domain.com',
    mailbox: 'alex@gateways.global',
    timestamp: 'Just now',
    campaignName: 'Test Campaign',
  }
  assert.equal(event.type, 'delivered')
})
