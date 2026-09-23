import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { clearRateLimitMemoryStore } from '@/app/api/_lib/rate-limit'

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

test('Blast API route: returns 400 when campaignId is missing or invalid', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({ action: 'start' }),
  })
  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.equal(json.ok, false)
  assert.equal(json.error, 'Validation failed')
})

test('Blast API route: returns 403 when role is viewer (requires operator)', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'viewer',
    },
    body: JSON.stringify({ campaignId: 'camp-123' }),
  })
  const res = await POST(req)
  assert.equal(res.status, 403)
  const json = await res.json()
  assert.equal(json.code, 'FORBIDDEN')
})

test('Blast API route: validates leads and campaign payload', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-test-role': 'operator',
    },
    body: JSON.stringify({
      campaignId: 'camp-123',
      action: 'start',
      leads: ['not-an-email'],
    }),
  })
  const res = await POST(req)
  assert.equal(res.status, 400)
  const json = await res.json()
  assert.equal(json.error, 'Validation failed')
})

test('Blast API route: enforces campaign_start rate limit (5/min)', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  let lastStatus = 200

  // 5 allowed requests
  for (let i = 0; i < 6; i++) {
    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'rate-limit-tester',
      },
      body: JSON.stringify({
        campaignId: `camp-rate-${i}`,
        action: 'start',
      }),
    })
    const res = await POST(req)
    lastStatus = res.status
  }

  // 6th request trips 5/min limit
  assert.equal(lastStatus, 429)
})

test('Blast API route: proxies successfully to Listmonk client and returns campaign details', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()

  // Mock global fetch for Listmonk API
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(url)
    if (urlStr.includes('/api/campaigns/999/status')) {
      return new Response(JSON.stringify({ data: true }), { status: 200 })
    }
    if (urlStr.includes('/api/campaigns/999')) {
      return new Response(
        JSON.stringify({
          data: {
            id: 999,
            uuid: 'mock-uuid-999',
            name: 'Listmonk Proxy Test',
            subject: 'Test Subject',
            from_email: 'dispatch@gateways.global',
            body: 'Hello world',
            content_type: 'richtext',
            type: 'regular',
            status: 'draft',
            lists: [1],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        }),
        { status: 200 }
      )
    }
    if (urlStr.includes('/api/campaigns')) {
      return new Response(
        JSON.stringify({
          data: {
            id: 999,
            uuid: 'mock-uuid-999',
            name: 'New Created Campaign',
            subject: 'New Subject',
            from_email: 'dispatch@gateways.global',
            body: 'Hello',
            content_type: 'richtext',
            type: 'regular',
            status: 'draft',
            lists: [1],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        }),
        { status: 200 }
      )
    }
    return originalFetch(url, init)
  }

  try {
    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'listmonk-proxy-test-user',
      },
      body: JSON.stringify({
        campaignId: 999,
        action: 'start',
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 200)
    const json = await res.json()
    assert.equal(json.ok, true)
    assert.equal(json.campaignId, 999)
    assert.equal(json.status, 'running')
    assert.equal(json.campaign.id, 999)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Blast API route: start refuses to report running when the campaign row cannot be written', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD
  const origListmonk = process.env.LISTMONK_API_URL

  try {
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'dispatch@gateways.global'
    process.env.SMTP_PASSWORD = 'secret-password'
    delete process.env.LISTMONK_API_URL

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'warmup-blast-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-warmup-1',
        action: 'start',
        from_email: 'dispatch@gateways.global',
        leadCount: 100,
      }),
    })

    // No database in tests, so there is no campaign row to mark running.
    // This used to answer ok/running and queue nothing.
    const res = await POST(req)
    assert.equal(res.status, 500)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.notEqual(json.status, 'running')
    assert.match(json.error, /Starting the campaign failed/)
  } finally {
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
    process.env.LISTMONK_API_URL = origListmonk
  }
})

