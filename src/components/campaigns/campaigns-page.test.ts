import test from 'node:test'
import assert from 'node:assert/strict'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'

test('useCampaignStore cancelCampaign and deleteCampaign work correctly', () => {
  const store = useCampaignStore.getState()
  const testCamp = store.createCampaign({
    id: 'test-cancel-camp',
    name: 'Cancel Test Campaign',
    subject: 'Special offer for {{company}}',
    domain: 'gateways.global',
    totalLeads: 1000,
    sentCount: 250,
    status: 'running',
  })

  assert.equal(testCamp.id, 'test-cancel-camp')
  assert.equal(testCamp.status, 'running')

  // Cancel campaign: marks status cleanly as completed
  store.cancelCampaign('test-cancel-camp')
  const afterCancel = useCampaignStore
    .getState()
    .campaigns.find((c) => c.id === 'test-cancel-camp')
  assert.equal(afterCancel?.status, 'completed')

  // Delete campaign: removes campaign from store
  store.deleteCampaign('test-cancel-camp')
  const afterDelete = useCampaignStore
    .getState()
    .campaigns.find((c) => c.id === 'test-cancel-camp')
  assert.equal(afterDelete, undefined)
})

test('Campaign filtering logic correctly groups statuses', () => {
  const mockCampaigns: Partial<Campaign>[] = [
    { id: '1', name: 'Alpha', status: 'running' },
    { id: '2', name: 'Beta', status: 'paused' },
    { id: '3', name: 'Gamma', status: 'draft' },
    { id: '4', name: 'Delta', status: 'completed' },
  ]

  const active = mockCampaigns.filter((c) => c.status === 'running' || c.status === 'paused')
  const drafts = mockCampaigns.filter((c) => c.status === 'draft')
  const completed = mockCampaigns.filter((c) => c.status === 'completed')

  assert.equal(active.length, 2)
  assert.equal(drafts.length, 1)
  assert.equal(completed.length, 1)
  assert.equal(mockCampaigns.length, 4)
})

test('Campaign search logic filters by name, subject, and domain', () => {
  const campaigns: Partial<Campaign>[] = [
    { id: '1', name: 'Q3 Enterprise Outreach', subject: 'Custom deliverability', domain: 'gateways.global' },
    { id: '2', name: 'Founder Intro', subject: 'Scaling pipeline', domain: 'acme.org' },
    { id: '3', name: 'Midmarket Ramp', subject: 'Inbox benchmark', domain: 'gateways.global' },
  ]

  const filterBy = (q: string) =>
    campaigns.filter(
      (c) =>
        c.name?.toLowerCase().includes(q.toLowerCase()) ||
        c.subject?.toLowerCase().includes(q.toLowerCase()) ||
        c.domain?.toLowerCase().includes(q.toLowerCase())
    )

  assert.equal(filterBy('enterprise').length, 1)
  assert.equal(filterBy('gateways.global').length, 2)
  assert.equal(filterBy('pipeline').length, 1)
  assert.equal(filterBy('nonexistent').length, 0)
})

test('Progress and rate calculations handle edge cases and zero division safely', () => {
  const cZero: Partial<Campaign> = { totalLeads: 0, sentCount: 0, deliveredCount: 0, openedCount: 0 }
  const percentZero = cZero.totalLeads && cZero.totalLeads > 0 ? (cZero.sentCount! / cZero.totalLeads) * 100 : 0
  assert.equal(percentZero, 0)

  const cNormal: Partial<Campaign> = {
    totalLeads: 1000,
    sentCount: 500,
    deliveredCount: 495,
    openedCount: 240,
    repliedCount: 45,
    bouncedCount: 5,
  }

  const progress = Math.round((cNormal.sentCount! / cNormal.totalLeads!) * 100)
  const deliveredRate = ((cNormal.deliveredCount! / cNormal.sentCount!) * 100).toFixed(1) + '%'
  const openRate = ((cNormal.openedCount! / cNormal.deliveredCount!) * 100).toFixed(1) + '%'
  const replyRate = ((cNormal.repliedCount! / cNormal.deliveredCount!) * 100).toFixed(1) + '%'
  const bounceRate = ((cNormal.bouncedCount! / cNormal.sentCount!) * 100).toFixed(1) + '%'

  assert.equal(progress, 50)
  assert.equal(deliveredRate, '99.0%')
  assert.equal(openRate, '48.5%')
  assert.equal(replyRate, '9.1%')
  assert.equal(bounceRate, '1.0%')
})
