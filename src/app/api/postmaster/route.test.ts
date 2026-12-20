import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

// Stub server-only before dynamically loading server route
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

let getHandler: typeof import('./route').GET
let postHandler: typeof import('./route').POST

async function getHandlers() {
  if (!getHandler || !postHandler) {
    const route = await import('./route')
    getHandler = route.GET
    postHandler = route.POST
  }
  return { GET: getHandler, POST: postHandler }
}

test('Postmaster API: GET returns evaluation and record for gateways.global', async () => {
  const { GET } = await getHandlers()
  const req = new NextRequest('http://localhost:3000/api/postmaster?domain=gateways.global', {
    headers: { 'x-test-role': 'viewer' },
  })

  const res = await GET(req)
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.domain, 'gateways.global')
  assert.equal(json.evaluation.reputation, 'UNKNOWN')
  assert.equal(json.evaluation.status, 'yellow')
})

test('Postmaster API: an observed bad reputation is red on subsequent GET', async () => {
  const { GET, POST } = await getHandlers()
  const seeded = await POST(new NextRequest('http://localhost:3000/api/postmaster', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': 'operator' },
    body: JSON.stringify({ domain: 'bad.example.test', reputation: 'BAD' }),
  }))
  assert.equal(seeded.status, 200)
  const res = await GET(new NextRequest('http://localhost:3000/api/postmaster?domain=bad.example.test', {
    headers: { 'x-test-role': 'viewer' },
  }))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.data.reputation, 'BAD')
  assert.equal(json.evaluation.reputation, 'BAD')
  assert.equal(json.evaluation.status, 'red')
})

test('Postmaster API: POST requires operator role and updates domain reputation', async () => {
  const { POST } = await getHandlers()

  // Viewer role is forbidden
  const reqViewer = new NextRequest('http://localhost:3000/api/postmaster', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({
      domain: 'getgatewaysglobal.com',
      reputation: 'HIGH',
      userReportedSpamRate: 0.0002,
    }),
  })
  const resViewer = await POST(reqViewer)
  assert.equal(resViewer.status, 403)

  // Operator role succeeds
  const reqOperator = new NextRequest('http://localhost:3000/api/postmaster', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({
      domain: 'getgatewaysglobal.com',
      reputation: 'HIGH',
      userReportedSpamRate: 0.0002,
      spfSuccessRate: 1.0,
      dkimSuccessRate: 1.0,
      dmarcSuccessRate: 1.0,
    }),
  })
  const resOperator = await POST(reqOperator)
  assert.equal(resOperator.status, 200)
  const json = await resOperator.json()
  assert.equal(json.ok, true)
  assert.equal(json.record.reputation, 'HIGH')
  assert.equal(json.evaluation.status, 'green')
})
