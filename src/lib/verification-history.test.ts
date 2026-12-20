import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAndValidateContacts } from './csv-importer'
import { lookupHistory, applyVerifiedAudience } from './verification-history'
import type { MailboxCheck } from './mailbox-verdict'

test('campaign audit requires fresh deliverable evidence and preserves suppression and duplicates', () => {
  const candidates = parseAndValidateContacts('email\na@test.invalid\nb@test.invalid\nc@test.invalid\nd@test.invalid\ne@test.invalid\nf@test.invalid\na@test.invalid')
  candidates.contacts[1].status = 'already-suppressed'
  const checks = new Map(candidates.contacts.slice(0,5).map(({email}, i) => [email, {
    email, verdict: i === 3 ? 'risky' : 'deliverable',
    providerStatus: i === 4 ? 'dns_error' : 'ok',
    checkedAt: new Date(i === 2 ? 0 : Date.now()).toISOString(),
  } as MailboxCheck]))
  const result = applyVerifiedAudience(candidates, checks)
  assert.deepEqual(result.contacts.map(row => row.status), ['deliverable','already-suppressed','unverifiable','risky','unverifiable','unverifiable','duplicate'])
  assert.equal(result.valid, 1)
})

test('cache-only history requests batch large inputs without creating checks and reject partial results', async t => {
  const addresses = Array.from({ length: 100001 }, (_, i) => i + '@test.invalid')
  const sizes: number[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { emails, lookupOnly } = JSON.parse(init.body as string)
    assert.equal(lookupOnly, true)
    sizes.push(emails.length)
    return sizes.length === 21 ? new Response(null, {status: 502}) : Response.json({verdicts: []})
  })
  await assert.rejects(lookupHistory(addresses), /502/)
  assert.deepEqual(sizes, [...Array(20).fill(5000), 1])
})
