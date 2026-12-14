import { test } from 'node:test'
import assert from 'node:assert/strict'

// Stub server-only before importing the module under test
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('module')
  const origRequire = mod.prototype.require
  mod.prototype.require = function (path: string) {
    if (path === 'server-only') return {}
    return origRequire.apply(this, arguments)
  }
} catch {}

import { sendTimeVerdict } from './send-time-verify'

const REACHER = 'http://127.0.0.1:8085'

function reacherReplies(byEmail: Record<string, object>, delayMs = 0) {
  return async (_url: RequestInfo | URL, init?: RequestInit) => {
    const email = JSON.parse(String(init?.body || '{}')).to_email
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
    return new Response(JSON.stringify({ input: email, ...(byEmail[email] ?? { is_reachable: 'safe' }) }), {
      status: 200,
    })
  }
}

test('sendTimeVerdict skips and suppresses an address Reacher says does not exist', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = reacherReplies({
    'gone@att.net': { is_reachable: 'invalid', smtp: { is_deliverable: false }, misc: { is_disposable: false } },
  }) as typeof fetch
  try {
    assert.deepEqual(await sendTimeVerdict('gone@att.net', REACHER), {
      reason: 'Mailbox does not exist (550)',
      suppress: true,
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sendTimeVerdict skips a disposable address without suppressing it', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = reacherReplies({
    'burner@mailinator.com': { is_reachable: 'risky', misc: { is_disposable: true } },
  }) as typeof fetch
  try {
    assert.deepEqual(await sendTimeVerdict('burner@mailinator.com', REACHER), {
      reason: 'Disposable email provider',
      suppress: false,
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sendTimeVerdict sends when the answer is safe, risky, unknown, or Reacher is down', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = reacherReplies({
    'catchall@corp.com': { is_reachable: 'risky', smtp: { is_catch_all: true } },
    'slow@yahoo.com': { is_reachable: 'unknown' },
  }) as typeof fetch
  try {
    assert.equal(await sendTimeVerdict('ok@gmail.com', REACHER), null)
    assert.equal(await sendTimeVerdict('catchall@corp.com', REACHER), null)
    assert.equal(await sendTimeVerdict('slow@yahoo.com', REACHER), null)
    globalThis.fetch = (async () => {
      throw new Error('ECONNREFUSED')
    }) as typeof fetch
    assert.equal(await sendTimeVerdict('ok@gmail.com', REACHER), null)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sendTimeVerdict sends unchecked when no Reacher is configured', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = (async () => {
    called = true
    return new Response('{}')
  }) as typeof fetch
  try {
    assert.equal(await sendTimeVerdict('ok@gmail.com', ''), null)
    assert.equal(called, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sendTimeVerdict runs at most 4 Reacher checks at once', async () => {
  const originalFetch = globalThis.fetch
  let inFlight = 0
  let peak = 0
  const slow = reacherReplies({}, 20)
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    inFlight++
    peak = Math.max(peak, inFlight)
    try {
      return await slow(url, init)
    } finally {
      inFlight--
    }
  }) as typeof fetch
  try {
    const verdicts = await Promise.all(
      Array.from({ length: 18 }, (_, i) => sendTimeVerdict(`lead${i}@gmail.com`, REACHER))
    )
    assert.equal(verdicts.length, 18)
    assert.equal(peak, 4)
  } finally {
    globalThis.fetch = originalFetch
  }
})
