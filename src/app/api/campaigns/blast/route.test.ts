import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { POST } from './route'
import { addSuppression } from '@/lib/suppression'
import { fetchAuditLog } from '@/lib/supabase'

test('Blast API route: returns 400 when campaignId is missing', async () => {
  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    body: JSON.stringify({ action: 'start' }),
  })
  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.equal(json.ok, false)
  assert.equal(json.error, 'campaignId is required')
})

test('Blast API route: returns 422 when requested send volume exceeds ramp cap', async () => {
  const domain = 'gateways.global'
  const campId = `camp-overcap-${Date.now()}`

  // Requesting an enormous number of leads that exceeds any realistic daily ramp cap
  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    body: JSON.stringify({
      campaignId: campId,
      action: 'start',
      domain,
      leadCount: 999999,
      actor: 'operator-test',
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 422, 'Should reject over-cap blast with HTTP 422')

  const json = await res.json()
  assert.equal(json.ok, false)
  assert.equal(json.error, 'Ramp cap exceeded for today')
  assert.equal(json.requested, 999999)
  assert.ok(typeof json.allowed === 'number')
  assert.ok(json.blocked > 0)
  assert.ok(typeof json.reason === 'string')

  // Verify audit log recorded the rejected attempt
  const logs = await fetchAuditLog({ campaignId: campId })
  assert.ok(logs.length >= 1)
  assert.equal(logs[0].action, 'blast_start_rejected')
  assert.equal(logs[0].actor, 'operator-test')
})

test('Blast API route: filters suppressed emails first so they do not count against cap', async () => {
  const domain = 'blast-route-test.org'
  const campId = `camp-suppressed-blast-${Date.now()}`

  // Suppress an email first
  await addSuppression(domain, 'unsubscribed@blast-route-test.org', 'unsubscribe')

  const recipients = [
    'sendable1@blast-route-test.org',
    'sendable2@blast-route-test.org',
    'unsubscribed@blast-route-test.org',
  ]

  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    body: JSON.stringify({
      campaignId: campId,
      action: 'start',
      domain,
      recipients,
      actor: 'compliance-agent',
    }),
  })

  const res = await POST(req)
  assert.equal(res.status, 200)

  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.suppressedCount, 1)
  assert.equal(json.sendableCount, 2)

  // Verify audit log has the details
  const logs = await fetchAuditLog({ campaignId: campId })
  assert.ok(logs.length >= 1)
  assert.equal(logs[0].action, 'blast_start')
  assert.equal(logs[0].detail?.suppressedCount, 1)
})
