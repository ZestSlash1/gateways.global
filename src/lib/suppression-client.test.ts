import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { filterSuppressed, SUPPRESSION_CHECK_CHUNK } from './suppression-client'

const emails = (n: number) => Array.from({ length: n }, (_, i) => `lead${i}@example.com`)

test('filterSuppressed splits a list larger than the route allows into chunks and merges the answers', async (t) => {
  const sizes: number[] = []
  mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string)
    sizes.push(body.emails.length)
    const [first, ...rest] = body.emails as string[]
    return new Response(JSON.stringify({ sendable: rest, suppressed: [{ email: first, reason: 'unsubscribe' }] }))
  })
  t.after(() => mock.restoreAll())

  const list = emails(21_648)
  const result = await filterSuppressed('gateways.global', list)

  assert.deepEqual(sizes, [SUPPRESSION_CHECK_CHUNK, SUPPRESSION_CHECK_CHUNK, SUPPRESSION_CHECK_CHUNK, SUPPRESSION_CHECK_CHUNK, 1_648])
  assert.ok(sizes.every((n) => n <= 20_000))
  assert.equal(result.suppressed.length, 5)
  assert.equal(result.sendable.length, 21_648 - 5)
})

test('filterSuppressed fails closed when any chunk fails', async (t) => {
  let call = 0
  mock.method(globalThis, 'fetch', async () => {
    call++
    return call === 2
      ? new Response('{}', { status: 500 })
      : new Response(JSON.stringify({ sendable: [], suppressed: [] }))
  })
  t.after(() => mock.restoreAll())

  await assert.rejects(filterSuppressed('gateways.global', emails(12_000)), /Suppression check failed \(500\)/)
})

test('filterSuppressed makes no request for an empty list', async (t) => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}'))
  t.after(() => mock.restoreAll())

  assert.deepEqual(await filterSuppressed('gateways.global', []), { sendable: [], suppressed: [] })
  assert.equal(fetchMock.mock.callCount(), 0)
})
