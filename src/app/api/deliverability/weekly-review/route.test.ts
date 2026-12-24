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
  // Ignore in environments where 'module' is unavailable
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET } from './route'
import { seedSendingDomainsForTesting } from '@/lib/sending-domains.fixture'

test('GET /api/deliverability/weekly-review returns deliverability report', async () => {
  seedSendingDomainsForTesting()
  const req = new NextRequest('http://localhost:3000/api/deliverability/weekly-review?days=7')
  const res = await GET(req)
  assert.equal(res.status, 200)

  const body = await res.json()
  assert.ok(body.generatedAt)
  assert.equal(body.periodDays, 7)
  assert.ok(Array.isArray(body.domains))
  assert.ok(body.domains.length >= 3)
  assert.ok(Array.isArray(body.actionItems))
  assert.ok(body.transportRecommendation)
})
