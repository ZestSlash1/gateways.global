// Stub 'server-only' in the test runner before importing server modules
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
} catch {
  // Ignore
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyDsn } from './bounce-scanner'

test('bad addresses are hard bounces (suppressed)', () => {
  assert.equal(classifyDsn('failed', '5.1.1'), 'hard') // unknown user
  assert.equal(classifyDsn('failed', '5.1.10'), 'hard') // Outlook: recipient not found
  assert.equal(classifyDsn('failed', '5.2.1'), 'hard') // mailbox disabled
  assert.equal(classifyDsn('failed', '5.5.0'), 'hard') // Outlook: mailbox unavailable
  assert.equal(classifyDsn('failed', undefined), 'hard')
})

test('policy and reputation rejections are blocks, not bad addresses', () => {
  assert.equal(classifyDsn('failed', '5.7.1'), 'block') // Gmail: low sending-domain reputation
  assert.equal(classifyDsn('failed', '5.7.26'), 'block') // DMARC/auth failure
  assert.equal(classifyDsn('failed', '5.7.25'), 'block') // missing PTR
  assert.equal(classifyDsn('failed', '5.2.2'), 'block') // mailbox full
})

test('temporary failures are soft; unrelated DSNs are ignored', () => {
  assert.equal(classifyDsn('delayed', '4.4.1'), 'soft')
  assert.equal(classifyDsn('failed', '4.2.2'), 'soft')
  assert.equal(classifyDsn('delivered', '2.0.0'), null)
})
