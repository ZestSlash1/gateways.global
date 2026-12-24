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

test('Mailbox Manage API: returns 403 for delete when user is viewer', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/manage', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({ action: 'delete', emails: ['test@example.com'] }),
  })
  const res = await POST(req)
  assert.equal(res.status, 403)
})

test('Mailbox Manage API: returns 400 for delete when emails are missing', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/manage', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ action: 'delete' }),
  })
  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.match(json.error, /email/i)
})

test('Mailbox Manage API: successfully handles delete action for single email and array of emails', async () => {
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/mailboxes/manage', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({
      action: 'delete',
      emails: ['remove1@gateways.global', 'remove2@gateways.global'],
    }),
  })
  const res = await POST(req)
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(typeof json.deletedCount, 'number')
  assert.ok(Array.isArray(json.emails))
  assert.deepEqual(json.emails, ['remove1@gateways.global', 'remove2@gateways.global'])
})

test('Mailbox Manage API: supports DELETE method with body emails and query param', async () => {
  const route = await import('./route')
  const DELETE = route.DELETE

  // 1. DELETE with single email in body
  const req1 = new NextRequest('http://localhost:3000/api/mailboxes/manage', {
    method: 'DELETE',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ email: 'single@gateways.global' }),
  })
  const res1 = await DELETE(req1)
  assert.equal(res1.status, 200)
  const json1 = await res1.json()
  assert.equal(json1.ok, true)
  assert.deepEqual(json1.emails, ['single@gateways.global'])

  // 2. DELETE with query param ?email=...
  const req2 = new NextRequest('http://localhost:3000/api/mailboxes/manage?email=query@gateways.global', {
    method: 'DELETE',
    headers: {
      'x-test-role': 'operator',
    },
  })
  const res2 = await DELETE(req2)
  assert.equal(res2.status, 200)
  const json2 = await res2.json()
  assert.equal(json2.ok, true)
  assert.deepEqual(json2.emails, ['query@gateways.global'])
})
