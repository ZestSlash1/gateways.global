import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewLists } from './list-batch'
import { buildCleanCsv } from './email-validator'

test('reviews overlap, share duplicate work, preserve separate contacts, and combine once', async () => {
  let active = 0, peak = 0
  const lookedUp: string[] = []
  const fetchFn: typeof fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body))
    if (String(url).endsWith('preflight')) {
      active++
      peak = Math.max(active, peak)
      await new Promise(r => setTimeout(r, 15))
      active--
      return Response.json({ results: body.domains.map((domain: string) => ({ domain, mailServerStatus: 'ok', route: 'mx' })) })
    }
    if (String(url).includes('suppression-check')) return Response.json({ suppressed: [] })
    assert.equal(body.lookupOnly, true)
    lookedUp.push(...body.emails)
    return Response.json({ configured: false, verdicts: body.emails.map((email: string) => ({
      email, verdict: 'deliverable', checkedAt: '2026-12-21', provider: 'fixture', reason: 'fixture',
    })) })
  }
  const lists = Array.from({ length: 5 }, (_, i) => ({
    label: 'file' + i,
    rows: [{ email: 'user' + i + '@gmail.com' }, { email: 'Shared@outlook.com', company: 'Team' + i }, { email: 'shared@outlook.com' }],
  }))
  const result = await reviewLists(lists, { provider: 'hygiene', fetchFn })
  assert.equal(peak, 3)
  assert.equal(lookedUp.length, 6)
  assert.equal(result.files[2].counts.duplicate, 1)
  assert.equal(result.files[2].records[1].company, 'Team2')
  assert.equal(result.combined.counts.duplicate, 9)
  assert.equal(result.combined.counts.deliverable, 6)
  assert.equal(buildCleanCsv(result.combined.records).split('\r\n').length, 7)
})

test('batch checks limits and cancellation before making any requests', async () => {
  const list = { label: 'A', rows: [{ email: 'a@example.org' }] }
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(reviewLists([list], { signal: controller.signal }), { name: 'AbortError' })
  await assert.rejects(reviewLists([list], { provider: 'zerobounce' }), /free/)
  const full = { ...list, rows: Array(100000).fill(list.rows[0]) }
  await assert.rejects(reviewLists([full, full, full, list], {}), /300,000/)
  await assert.rejects(reviewLists([{ ...list, rows: [] }], {}), /100,000/)
})
