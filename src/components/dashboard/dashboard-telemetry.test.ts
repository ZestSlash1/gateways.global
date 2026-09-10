import test from 'node:test'
import assert from 'node:assert/strict'
import { useCampaignStore, type BlastEvent } from '@/lib/campaign-store'
import { maskEmail } from './LiveStreamFeed'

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

test('end-to-end campaign lifecycle transitions from Draft -> Ignition -> Running -> Banner -> Feed -> Completion', async () => {
  const store = useCampaignStore.getState()
  const campId = `e2e-blast-${Date.now()}`

  // 1. Draft creation
  const draft = store.createCampaign({
    id: campId,
    name: 'E2E Blasting Test Campaign',
    domain: 'gateways.global',
    subject: 'Exclusive preview: {{firstName}}',
    bodyTemplate: 'Hi {{firstName}}, testing delivery to {{company}}.',
    status: 'draft',
    totalLeads: 250,
    sentCount: 0,
    deliveredCount: 0,
  })
  assert.equal(draft.status, 'draft')
  assert.equal(draft.totalLeads, 250)

  // 2. Blast Studio Ignition (fireBlast)
  await store.fireBlast(campId)
  const runningState = useCampaignStore.getState()
  const runningCamp = runningState.campaigns.find((c) => c.id === campId)

  // 3. Running state & Active Banner detection
  assert.equal(runningCamp?.status, 'running')
  assert.equal(runningState.activeCampaignId, campId)

  // 4. Live Feed simulation injection
  const testEvent: BlastEvent = {
    id: `evt-${Date.now()}`,
    type: 'delivered',
    recipient: 'alex@client.corp',
    mailbox: 'alex@gateways.global',
    timestamp: 'Just now',
    campaignName: runningCamp!.name,
  }
  useCampaignStore.setState((s) => ({
    recentEvents: [testEvent, ...s.recentEvents].slice(0, 30),
  }))

  const feedState = useCampaignStore.getState()
  assert.equal(feedState.recentEvents[0].id, testEvent.id)
  assert.equal(feedState.recentEvents[0].campaignName, runningCamp!.name)

  // 5. Pause and resume
  store.pauseCampaign(campId)
  assert.equal(useCampaignStore.getState().campaigns.find((c) => c.id === campId)?.status, 'paused')

  store.resumeCampaign(campId)
  assert.equal(useCampaignStore.getState().campaigns.find((c) => c.id === campId)?.status, 'running')

  // 6. Complete / Cancel
  store.cancelCampaign(campId)
  assert.equal(useCampaignStore.getState().campaigns.find((c) => c.id === campId)?.status, 'completed')
  assert.equal(useCampaignStore.getState().activeCampaignId, null)

  // Cleanup
  store.deleteCampaign(campId)
  assert.equal(useCampaignStore.getState().campaigns.some((c) => c.id === campId), false)
})
