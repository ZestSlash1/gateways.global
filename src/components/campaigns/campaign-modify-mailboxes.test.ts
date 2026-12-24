import test from 'node:test'
import assert from 'node:assert/strict'
import { useCampaignStore } from '@/lib/campaign-store'

test('modifyCampaign: can update selectedMailboxes pool (add and remove mailboxes)', async () => {
  const store = useCampaignStore.getState()
  const campId = '22222222-2222-4222-8222-222222222222'

  // Seed a campaign with initial mailboxes
  store.createCampaign({
    id: campId,
    name: 'Mailbox Pool Test Campaign',
    subject: 'Subject Line',
    domain: 'getgatewaysglobal.com',
    status: 'draft',
    throttling: {
      minDelaySeconds: 20,
      maxDelaySeconds: 45,
      maxPerHour: 180,
      selectedMailboxes: ['hello@getgatewaysglobal.com'],
    },
  })

  const initial = useCampaignStore.getState().campaigns.find((c) => c.id === campId)
  assert.deepEqual(initial?.throttling.selectedMailboxes, ['hello@getgatewaysglobal.com'])

  // Add a second mailbox to the pool
  await store.modifyCampaign(campId, {
    throttling: {
      ...initial!.throttling,
      selectedMailboxes: ['hello@getgatewaysglobal.com', 'team@getgatewaysglobal.com'],
    },
  })

  const afterAdd = useCampaignStore.getState().campaigns.find((c) => c.id === campId)
  assert.deepEqual(afterAdd?.throttling.selectedMailboxes, [
    'hello@getgatewaysglobal.com',
    'team@getgatewaysglobal.com',
  ])

  // Remove the first mailbox, leaving only the second
  await store.modifyCampaign(campId, {
    throttling: {
      ...afterAdd!.throttling,
      selectedMailboxes: ['team@getgatewaysglobal.com'],
    },
  })

  const afterRemove = useCampaignStore.getState().campaigns.find((c) => c.id === campId)
  assert.deepEqual(afterRemove?.throttling.selectedMailboxes, ['team@getgatewaysglobal.com'])
})

test('modifyCampaign: preserves throttling parameters when changing mailboxes', async () => {
  const store = useCampaignStore.getState()
  const campId = '33333333-3333-4333-8333-333333333333'

  store.createCampaign({
    id: campId,
    name: 'Throttling Preserved Campaign',
    subject: 'Hello',
    domain: 'getgatewaysglobal.com',
    status: 'draft',
    throttling: {
      minDelaySeconds: 45,
      maxDelaySeconds: 90,
      maxPerHour: 60,
      selectedMailboxes: ['hello@getgatewaysglobal.com'],
    },
  })

  await store.modifyCampaign(campId, {
    throttling: {
      minDelaySeconds: 45,
      maxDelaySeconds: 90,
      maxPerHour: 60,
      selectedMailboxes: ['team@getgatewaysglobal.com', 'invoicing@getgatewaysglobal.com'],
    },
  })

  const updated = useCampaignStore.getState().campaigns.find((c) => c.id === campId)
  assert.equal(updated?.throttling.minDelaySeconds, 45)
  assert.equal(updated?.throttling.maxDelaySeconds, 90)
  assert.equal(updated?.throttling.maxPerHour, 60)
  assert.deepEqual(updated?.throttling.selectedMailboxes, [
    'team@getgatewaysglobal.com',
    'invoicing@getgatewaysglobal.com',
  ])
})
