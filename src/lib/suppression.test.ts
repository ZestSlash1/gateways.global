import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterSuppressed, addSuppression, handleBounceOrComplaint } from './suppression'
import { fetchSuppressionList } from './supabase'

test('suppression: filterSuppressed with clean list returns all sendable', async () => {
  const domain = 'clean-brand.org'
  const emails = ['user1@clean-brand.org', 'user2@clean-brand.org', 'user3@other.com']

  const result = await filterSuppressed(domain, emails)
  assert.equal(result.sendable.length, 3)
  assert.equal(result.suppressed.length, 0)
  assert.deepEqual(result.sendable, emails)
})

test('suppression: addSuppression deduplication and case insensitivity', async () => {
  const domain = 'suppress-test.com'
  const email1 = 'Target.User@Domain.COM'
  const email2 = 'target.user@domain.com'

  await addSuppression(domain, email1, 'hard_bounce')
  await addSuppression(domain, email2, 'complaint')

  const list = await fetchSuppressionList(domain)
  // Should deduplicate by normalized domain + email
  const matches = list.filter((i) => i.email === 'target.user@domain.com')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].reason, 'complaint') // Updated to latest
})

test('suppression: filterSuppressed with partial suppression (hard_bounce, complaint, unsubscribe)', async () => {
  const domain = 'mixed-suppress.io'
  await addSuppression(domain, 'bounced@mixed-suppress.io', 'hard_bounce')
  await addSuppression(domain, 'complaint@mixed-suppress.io', 'complaint')
  await addSuppression(domain, 'unsub@mixed-suppress.io', 'unsubscribe')

  const inputEmails = [
    'valid1@mixed-suppress.io',
    'BOUNCED@mixed-suppress.io',
    'valid2@mixed-suppress.io',
    'complaint@MIXED-suppress.io',
    'unsub@mixed-suppress.io',
  ]

  const result = await filterSuppressed(domain, inputEmails)

  assert.equal(result.sendable.length, 2)
  assert.deepEqual(result.sendable, ['valid1@mixed-suppress.io', 'valid2@mixed-suppress.io'])

  assert.equal(result.suppressed.length, 3)
  const suppressedEmails = result.suppressed.map((s) => s.email.toLowerCase())
  assert.ok(suppressedEmails.includes('bounced@mixed-suppress.io'))
  assert.ok(suppressedEmails.includes('complaint@mixed-suppress.io'))
  assert.ok(suppressedEmails.includes('unsub@mixed-suppress.io'))

  const bounceItem = result.suppressed.find((s) => s.email.toLowerCase() === 'bounced@mixed-suppress.io')
  assert.equal(bounceItem?.reason, 'hard_bounce')
})

test('suppression: filterSuppressed with 100% suppressed list', async () => {
  const domain = 'fully-blocked.net'
  await addSuppression(domain, 'dead1@fully-blocked.net', 'hard_bounce')
  await addSuppression(domain, 'dead2@fully-blocked.net', 'manual')

  const inputEmails = ['dead1@fully-blocked.net', 'dead2@fully-blocked.net']
  const result = await filterSuppressed(domain, inputEmails)

  assert.equal(result.sendable.length, 0)
  assert.equal(result.suppressed.length, 2)
})

test('suppression: handleBounceOrComplaint helper sets correct reason', async () => {
  const domain = 'webhook-suppress.org'
  const res1 = await handleBounceOrComplaint(domain, 'spammer@webhook-suppress.org', 'spam')
  assert.equal(res1.reason, 'complaint')

  const res2 = await handleBounceOrComplaint(domain, 'bouncy@webhook-suppress.org', 'bounce')
  assert.equal(res2.reason, 'hard_bounce')

  const res3 = await handleBounceOrComplaint(domain, 'optout@webhook-suppress.org', 'unsubscribe')
  assert.equal(res3.reason, 'unsubscribe')

  const filterRes = await filterSuppressed(domain, [
    'spammer@webhook-suppress.org',
    'bouncy@webhook-suppress.org',
    'optout@webhook-suppress.org',
  ])
  assert.equal(filterRes.sendable.length, 0)
  assert.equal(filterRes.suppressed.length, 3)
})
