import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  checkAllocatedEmails,
  ALLOCATED_CHECK_CHUNK_SIZE,
  AllocatedLead,
} from './useLeadListAudit'

test('checkAllocatedEmails: returns empty map for 0 emails without making fetch calls', async () => {
  let fetchCalled = false
  const mockFetch = (async () => {
    fetchCalled = true
    return new Response(JSON.stringify({ ok: true, allocated: [] }))
  }) as unknown as typeof fetch

  const result = await checkAllocatedEmails([], 25000, mockFetch)
  assert.equal(fetchCalled, false)
  assert.equal(result.size, 0)
})

test('checkAllocatedEmails: chunks 64274 emails into batches <= ALLOCATED_CHECK_CHUNK_SIZE and merges results', async () => {
  const totalEmails = 64274
  const chunkSize = 25000
  const emails = Array.from({ length: totalEmails }, (_, i) => `lead${i}@example.com`)

  const recordedBatches: string[][] = []

  const mockFetch = (async (url: string, init?: RequestInit) => {
    assert.equal(url, '/api/fleet/missions/allocated')
    const body = JSON.parse(init?.body as string)
    recordedBatches.push(body.emails)

    // Suppose each chunk finds 1 allocated lead
    const batchIndex = recordedBatches.length
    const mockAllocated: AllocatedLead[] = [
      {
        email: body.emails[0],
        dotId: `dot-${batchIndex}`,
        dotName: `Dot ${batchIndex}`,
        missionTitle: `Mission ${batchIndex}`,
      },
    ]

    return new Response(
      JSON.stringify({ ok: true, allocated: mockAllocated }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }) as unknown as typeof fetch

  const result = await checkAllocatedEmails(emails, chunkSize, mockFetch)

  // 64274 emails in chunks of 25000 should result in 3 requests (25000, 25000, 14274)
  assert.equal(recordedBatches.length, 3)
  assert.equal(recordedBatches[0].length, 25000)
  assert.equal(recordedBatches[1].length, 25000)
  assert.equal(recordedBatches[2].length, 14274)

  // Merged result should contain 3 allocated leads
  assert.equal(result.size, 3)
  assert.ok(result.has('lead0@example.com'))
  assert.ok(result.has('lead25000@example.com'))
  assert.ok(result.has('lead50000@example.com'))
})

test('checkAllocatedEmails: throws when API responds with error', async () => {
  const emails = ['user1@example.com', 'user2@example.com']

  const mockFetch = (async () => {
    return new Response(
      JSON.stringify({ ok: false, error: 'Database unavailable' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }) as unknown as typeof fetch

  await assert.rejects(
    async () => {
      await checkAllocatedEmails(emails, 1, mockFetch)
    },
    {
      message: 'Database unavailable',
    }
  )
})

test('checkAllocatedEmails: respects cancellation callback', async () => {
  const emails = Array.from({ length: 100 }, (_, i) => `user${i}@example.com`)
  let callCount = 0

  const mockFetch = (async () => {
    callCount++
    return new Response(
      JSON.stringify({ ok: true, allocated: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }) as unknown as typeof fetch

  // Cancel after first batch
  let cancelled = false
  const result = await checkAllocatedEmails(emails, 10, mockFetch, () => {
    if (callCount >= 1) return true
    return false
  })

  assert.equal(callCount, 1)
  assert.equal(result.size, 0)
})
