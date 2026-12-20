import assert from 'node:assert/strict'
import test from 'node:test'
import { loginDestination } from './login-destination'

test('sign-in preserves local deep links and defaults to overview', () => {
  assert.equal(loginDestination(null), '/')
  assert.equal(loginDestination('/settings?mode=edit#postmaster'), '/settings?mode=edit#postmaster')
})

test('sign-in rejects external targets and ambiguous paths after normalization', () => {
  for (const target of ['https://example.org', '//example.org', '/\\example.org', '/x/..//example.org', '/\t/example.org']) {
    assert.equal(loginDestination(target), '/')
  }
})
