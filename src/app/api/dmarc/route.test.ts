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
import { GET, POST } from './route'

test('GET /api/dmarc returns domain reports for sending domains', async () => {
  const req = new NextRequest('http://localhost:3000/api/dmarc?domain=getgatewaysglobal.com')
  const res = await GET(req)
  assert.equal(res.status, 200)

  const body = await res.json()
  assert.ok(body.checkedAt)
  assert.ok(Array.isArray(body.domains))
  assert.equal(body.domains.length, 1)
  assert.equal(body.domains[0].domain, 'getgatewaysglobal.com')
  // The domain is public and live; should have published DMARC record
  assert.equal(body.domains[0].published, true)
  assert.equal(body.domains[0].compliant, true)
  assert.equal(body.domains[0].policy, 'quarantine')
})

test('POST /api/dmarc rejects invalid non-XML payload', async () => {
  const req = new NextRequest('http://localhost:3000/api/dmarc', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ invalid: 'data' }),
  })

  const res = await POST(req)
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.match(body.error, /Expected XML aggregate feedback report/)
})

test('POST /api/dmarc parses valid XML report payload', async () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8" ?>
<feedback>
  <report_metadata>
    <org_name>google.com</org_name>
    <email>noreply-dmarc-support@google.com</email>
    <report_id>123456789</report_id>
    <date_range>
      <begin>1727000000</begin>
      <end>1727086400</end>
    </date_range>
  </report_metadata>
  <policy_published>
    <domain>getgatewaysglobal.com</domain>
    <adkim>r</adkim>
    <aspf>r</aspf>
    <p>quarantine</p>
    <pct>100</pct>
  </policy_published>
  <record>
    <row>
      <source_ip>2.28.233.244</source_ip>
      <count>50</count>
      <policy_evaluated>
        <disposition>none</disposition>
        <dkim>pass</dkim>
        <spf>pass</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>getgatewaysglobal.com</header_from>
    </identifiers>
    <auth_results>
      <dkim>
        <domain>getgatewaysglobal.com</domain>
        <result>pass</result>
      </dkim>
      <spf>
        <domain>getgatewaysglobal.com</domain>
        <result>pass</result>
      </spf>
    </auth_results>
  </record>
</feedback>`

  const req = new NextRequest('http://localhost:3000/api/dmarc', {
    method: 'POST',
    headers: { 'content-type': 'application/xml' },
    body: sampleXml,
  })

  const res = await POST(req)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.status, 'analyzed')
  assert.equal(body.report.totalMessages, 50)
  assert.equal(body.report.passRatePercent, 100)
})
