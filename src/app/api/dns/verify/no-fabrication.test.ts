import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/dns/verify/route'

// Names containing "conduit" / "dispatch" / "verified" / "google" used to be
// special-cased into fully-passing SPF/DKIM/DMARC/MX with invented values
// whenever the real lookup found nothing. Verification must only ever report
// what DNS actually returned.
test('dns verify never fabricates a passing result for a domain with no DNS records', async () => {
  const prev = process.env.NODE_ENV
  ;(process.env as Record<string, string>).NODE_ENV = 'test'
  try {
    const req = new NextRequest('http://localhost:3000/api/dns/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
      body: JSON.stringify({ domain: 'conduit-dispatch-verified-google-xyz123.test' }),
    })
    const res = await POST(req)
    assert.equal(res.status, 200)
    const json = await res.json()

    assert.ok(Array.isArray(json.records) && json.records.length > 0)
    for (const rec of json.records) {
      assert.equal(rec.status, 'invalid', `${rec.type} must not be reported valid`)
      assert.ok(!String(rec.currentValue).includes('MIIBIjAN'), `${rec.type} must not show an invented key`)
    }
  } finally {
    ;(process.env as Record<string, string>).NODE_ENV = prev as string
  }
})
