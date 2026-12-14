import { test } from 'node:test'
import assert from 'node:assert/strict'

// Stub server-only before dynamically importing
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('module')
  const origRequire = mod.prototype.require
  mod.prototype.require = function (path: string) {
    if (path === 'server-only') {
      return {}
    }
    return origRequire.apply(this, arguments)
  }
} catch {}

import { verifyCampaignListPreflight, MAX_ALLOWED_PREDICTED_BOUNCE_RATE, PREFLIGHT_SAMPLE_SIZE } from './list-preflight-verifier'

test('List Preflight Verifier: approves 100% clean list', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({
        input: 'user@example.com',
        is_reachable: 'safe',
        smtp: { is_deliverable: true, is_catch_all: false },
        misc: { is_disposable: false },
      }),
      { status: 200 }
    )
  }

  try {
    const emails = ['alice@example.com', 'bob@example.com', 'charlie@example.com']
    const result = await verifyCampaignListPreflight(emails, { reacherUrl: 'http://127.0.0.1:8085' })

    assert.equal(result.isApproved, true)
    assert.equal(result.total, 3)
    assert.equal(result.invalidCount, 0)
    assert.equal(result.safeCount, 3)
    assert.equal(result.predictedBounceRate, 0)
    assert.equal(result.cleanRecipients.length, 3)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('List Preflight Verifier: approves list when invalid rate is within 2.0% ceiling and excludes bad addresses', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || '{}'))
    const email = body.to_email
    if (email === 'bad1@example.com') {
      return new Response(
        JSON.stringify({
          input: email,
          is_reachable: 'invalid',
          syntax: { is_valid_syntax: true },
          smtp: { is_deliverable: false },
          misc: { is_disposable: false },
        }),
        { status: 200 }
      )
    }
    return new Response(
      JSON.stringify({
        input: email,
        is_reachable: 'safe',
        smtp: { is_deliverable: true },
        misc: { is_disposable: false },
      }),
      { status: 200 }
    )
  }

  try {
    // 100 emails, 1 invalid = 1.0% bounce rate <= 2.0%
    const emails = ['bad1@example.com']
    for (let i = 0; i < 99; i++) {
      emails.push(`good${i}@example.com`)
    }

    const result = await verifyCampaignListPreflight(emails, { reacherUrl: 'http://127.0.0.1:8085' })

    assert.equal(result.isApproved, true)
    assert.equal(result.total, 100)
    assert.equal(result.invalidCount, 1)
    assert.equal(result.safeCount, 99)
    assert.equal(result.predictedBounceRate, 0.01)
    // The 1 invalid address MUST be excluded from cleanRecipients
    assert.equal(result.cleanRecipients.length, 99)
    assert.equal(result.cleanRecipients.includes('bad1@example.com'), false)
    assert.equal(result.invalidRecipients.includes('bad1@example.com'), true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('List Preflight Verifier: rejects list when invalid rate exceeds 2.0% threshold', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || '{}'))
    const email = body.to_email
    if (email.startsWith('bad')) {
      return new Response(
        JSON.stringify({
          input: email,
          is_reachable: 'invalid',
          smtp: { is_deliverable: false },
          misc: { is_disposable: false },
        }),
        { status: 200 }
      )
    }
    return new Response(
      JSON.stringify({
        input: email,
        is_reachable: 'safe',
        smtp: { is_deliverable: true },
        misc: { is_disposable: false },
      }),
      { status: 200 }
    )
  }

  try {
    // 100 emails, 3 invalid = 3.0% bounce rate > 2.0%
    const emails = ['bad1@example.com', 'bad2@example.com', 'bad3@example.com']
    for (let i = 0; i < 97; i++) {
      emails.push(`good${i}@example.com`)
    }

    const result = await verifyCampaignListPreflight(emails, { reacherUrl: 'http://127.0.0.1:8085' })

    assert.equal(result.isApproved, false)
    assert.equal(result.total, 100)
    assert.equal(result.invalidCount, 3)
    assert.equal(result.predictedBounceRate, 0.03)
    assert.match(result.rejectionReason!, /Predicted bounce rate \(3\.0%\) exceeds the maximum allowed threshold of 2\.0%/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('List Preflight Verifier: treats disposable email addresses as invalid predicted bounces', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body || '{}'))
    const email = body.to_email
    if (email === 'burner@mailinator.com') {
      return new Response(
        JSON.stringify({
          input: email,
          is_reachable: 'safe',
          smtp: { is_deliverable: true },
          misc: { is_disposable: true }, // disposable flag
        }),
        { status: 200 }
      )
    }
    return new Response(
      JSON.stringify({
        input: email,
        is_reachable: 'safe',
        smtp: { is_deliverable: true },
        misc: { is_disposable: false },
      }),
      { status: 200 }
    )
  }

  try {
    const emails = ['burner@mailinator.com', 'real@example.com']
    const result = await verifyCampaignListPreflight(emails, { reacherUrl: 'http://127.0.0.1:8085' })

    // 1 of 2 is disposable = 50% bounce rate > 2%
    assert.equal(result.isApproved, false)
    assert.equal(result.invalidCount, 1)
    assert.equal(result.invalidRecipients.includes('burner@mailinator.com'), true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('List Preflight Verifier: judges a large list on a random sample instead of verifying every address', async () => {
  const originalFetch = globalThis.fetch
  const checked: string[] = []
  globalThis.fetch = async (_url, init) => {
    const email = JSON.parse(String(init?.body || '{}')).to_email
    checked.push(email)
    // Every 10th address is dead: 10%, far over the 2% ceiling.
    const dead = Number(email.replace(/\D/g, '')) % 10 === 0
    return new Response(
      JSON.stringify({ input: email, is_reachable: dead ? 'invalid' : 'safe', misc: { is_disposable: false } }),
      { status: 200 }
    )
  }

  try {
    const emails = Array.from({ length: 21_648 }, (_, i) => `lead${i}@example.com`)
    const result = await verifyCampaignListPreflight(emails, { reacherUrl: 'http://127.0.0.1:8085' })

    assert.equal(checked.length, PREFLIGHT_SAMPLE_SIZE)
    assert.equal(new Set(checked).size, PREFLIGHT_SAMPLE_SIZE)
    assert.equal(result.total, 21_648)
    assert.equal(result.sampled, PREFLIGHT_SAMPLE_SIZE)
    assert.equal(result.isApproved, false)
    assert.match(result.rejectionReason!, /of a random sample of 200 \(from 21,648 addresses\)/)
    // Known-dead sampled addresses are left out; the rest are checked at send time.
    assert.equal(result.cleanRecipients.length, 21_648 - result.invalidCount)
  } finally {
    globalThis.fetch = originalFetch
  }
})
