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

let postHandler: typeof import('./route').POST

async function getPost() {
  if (!postHandler) {
    const route = await import('./route')
    postHandler = route.POST
  }
  return postHandler
}

test('Mailbox Create API: returns 403 when user is viewer', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({ prefix: 'invoicing' }),
  })
  const res = await POST(req)
  assert.equal(res.status, 403)
})

test('Mailbox Create API: returns 400 when prefix is missing or invalid', async () => {
  const POST = await getPost()
  const req1 = new NextRequest('http://localhost:3000/api/mailboxes/create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ prefix: '' }),
  })
  const res1 = await POST(req1)
  assert.equal(res1.status, 400)
  const json1 = await res1.json()
  assert.match(json1.error, /required/i)

  const req2 = new NextRequest('http://localhost:3000/api/mailboxes/create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ prefix: 'bad prefix!' }),
  })
  const res2 = await POST(req2)
  assert.equal(res2.status, 400)
  const json2 = await res2.json()
  assert.match(json2.error, /invalid mailbox name/i)
})

test('Mailbox Create API: returns 400 when domains list is empty', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ prefix: 'invoicing', domains: [] }),
  })
  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.match(json.error, /at least one sending domain/i)
})

test('Mailbox Create API: supports domains array and reports batch structure', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({
      prefix: 'invoicing',
      displayName: 'Invoicing Department',
      domains: ['getgatewaysglobal.com', 'getgatewaysglobal.net'],
    }),
  })
  const res = await POST(req)
  // In unit test env without live Mailcow API key, it attempts both domains and reports failed or ok structure
  const json = await res.json()
  if (json.ok) {
    assert.equal(typeof json.createdCount, 'number')
    assert.ok(Array.isArray(json.mailboxes))
  } else {
    // Both domains failed due to unconfigured test env mailcow key
    assert.ok(Array.isArray(json.failed))
    assert.equal(json.failed.length, 2)
    assert.equal(json.failed[0].domain, 'getgatewaysglobal.com')
    assert.equal(json.failed[1].domain, 'getgatewaysglobal.net')
  }
})
