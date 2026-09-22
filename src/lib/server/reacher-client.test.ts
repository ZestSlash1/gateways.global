import test from 'node:test'
import assert from 'node:assert/strict'
import { checkEmailWithReacher, batchVerifyWithReacher } from './reacher-client'

test('checkEmailWithReacher maps safe reachability to deliverable', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = async (url, init) => {
    assert.equal(url.toString(), 'http://127.0.0.1:8085/v0/check_email')
    const body = JSON.parse(init?.body as string)
    assert.equal(body.to_email, 'user@example.com')

    return new Response(
      JSON.stringify({
        input: 'user@example.com',
        is_reachable: 'safe',
        misc: { is_disposable: false, is_role_account: false },
        mx: { accepts_mail: true },
        smtp: { can_connect_smtp: true, is_catch_all: false, is_deliverable: true, is_disabled: false },
        syntax: { is_valid_syntax: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const result = await checkEmailWithReacher('user@example.com', 'http://127.0.0.1:8085')
  assert.equal(result.email, 'user@example.com')
  assert.equal(result.reachability, 'safe')
  assert.equal(result.isDeliverable, true)
  assert.equal(result.isCatchAll, false)
  assert.equal(result.bounceReason, 'Mailbox confirmed')
})

test('checkEmailWithReacher maps invalid reachability to undeliverable', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({
        input: 'baduser@example.com',
        is_reachable: 'invalid',
        misc: { is_disposable: false, is_role_account: false },
        mx: { accepts_mail: true },
        smtp: { can_connect_smtp: true, is_catch_all: false, is_deliverable: false, is_disabled: false },
        syntax: { is_valid_syntax: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const result = await checkEmailWithReacher('baduser@example.com', 'http://127.0.0.1:8085')
  assert.equal(result.reachability, 'invalid')
  assert.equal(result.isDeliverable, false)
  assert.equal(result.bounceReason, 'Mailbox does not exist (550)')
})

test('checkEmailWithReacher maps risky catch-all domain accurately', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({
        input: 'contact@catchalldomain.com',
        is_reachable: 'risky',
        misc: { is_disposable: false, is_role_account: false },
        mx: { accepts_mail: true },
        smtp: { can_connect_smtp: true, is_catch_all: true, is_deliverable: true, is_disabled: false },
        syntax: { is_valid_syntax: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const result = await checkEmailWithReacher('contact@catchalldomain.com', 'http://127.0.0.1:8085')
  assert.equal(result.reachability, 'risky')
  assert.equal(result.isCatchAll, true)
  assert.equal(result.bounceReason, 'Catch-all domain')
})

test('checkEmailWithReacher handles network error or timeout with unknown reachability', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = async () => {
    throw new Error('Connection refused')
  }

  const result = await checkEmailWithReacher('timeout@example.com', 'http://127.0.0.1:8085')
  assert.equal(result.reachability, 'unknown')
  assert.equal(result.isDeliverable, false)
  assert.equal(result.bounceReason, 'Connection timed out or blocked')
})

test('batchVerifyWithReacher processes emails in batches', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init?.body as string)
    return new Response(
      JSON.stringify({
        input: body.to_email,
        is_reachable: 'safe',
        misc: { is_disposable: false, is_role_account: false },
        mx: { accepts_mail: true },
        smtp: { can_connect_smtp: true, is_catch_all: false, is_deliverable: true, is_disabled: false },
        syntax: { is_valid_syntax: true },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }

  const emails = ['user1@test.com', 'user2@test.com', 'user3@test.com']
  const results = await batchVerifyWithReacher(emails, 'http://127.0.0.1:8085', 2)

  assert.equal(results.length, 3)
  assert.deepEqual(results.map((r) => r.email), emails)
  assert.ok(results.every((r) => r.isDeliverable))
})
