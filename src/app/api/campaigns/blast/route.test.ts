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

const originalGlobalFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  if (String(url).includes('/checkv2')) {
    return new Response(JSON.stringify({ score: 0.5, symbols: {} }), { status: 200 })
  }
  return originalGlobalFetch(url, init)
}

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
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/checkv2')) {
      return new Response(JSON.stringify({ score: 0.5, symbols: {} }), { status: 200 })
    }
    return originalFetch(url, init)
  }

  try {
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'hello@getgatewaysglobal.com'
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
        from_email: 'hello@getgatewaysglobal.com',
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
    globalThis.fetch = originalFetch
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
    process.env.LISTMONK_API_URL = origListmonk
  }
})

test('Blast API route: start rejects list when predicted bounce rate exceeds 2.0% ceiling', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD
  const origReacher = process.env.REACHER_API_URL

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const urlStr = String(url)
    if (urlStr.includes('/v0/check_email')) {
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
    return originalFetch(url, init)
  }

  try {
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'hello@getgatewaysglobal.com'
    process.env.SMTP_PASSWORD = 'secret-password'
    process.env.REACHER_API_URL = 'http://127.0.0.1:8085'

    // 10 emails, 1 bad = 10% bounce rate > 2.0%
    const leads = ['bad1@example.com']
    for (let i = 0; i < 9; i++) {
      leads.push(`good${i}@example.com`)
    }

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'preflight-gate-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-preflight-1',
        action: 'start',
        from_email: 'hello@getgatewaysglobal.com',
        leads,
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 400)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.match(json.error, /Predicted bounce rate \(10\.0%\) exceeds the maximum allowed threshold of 2\.0%/)
    assert.equal(json.details.invalidCount, 1)
  } finally {
    globalThis.fetch = originalFetch
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
    process.env.REACHER_API_URL = origReacher
  }
})

test('Blast API route: refuses to send from resting domain gateways.global', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const { _setSendingDomainsForTesting } = await import('@/lib/warmup-guard')

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD

  try {
    _setSendingDomainsForTesting([
      {
        domain: 'gateways.global',
        state: 'resting',
        daily_cap: 0,
        ceiling_cap: 150,
        consecutive_clean_days: 0,
        aging_days: 7,
        aging_started_at: '2026-09-16T00:00:00.000Z',
        approved_at: '2026-10-06T00:00:00.000Z',
        last_advanced_on: null,
      },
    ])
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'dispatch@gateways.global'
    process.env.SMTP_PASSWORD = 'secret-password'

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'resting-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-resting-1',
        action: 'start',
        from_email: 'dispatch@gateways.global',
        leads: ['user@example.com'],
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 400)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.match(json.error, /gateways\.global.*resting/i)
  } finally {
    _setSendingDomainsForTesting([])
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
  }
})

test('Blast API route: blocks start with 422 when content quality scanner detects deceptive OTP/callback lures', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD

  try {
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'hello@getgatewaysglobal.com'
    process.env.SMTP_PASSWORD = 'secret-password'

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'content-gate-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-content-1',
        action: 'start',
        from_email: 'hello@getgatewaysglobal.com',
        subject: 'Quick chat regarding your checkout / setup optimization',
        bodyTemplate:
          '<p>Hi {{firstName}},</p><p>To verify your request, your one-time passcode (OTP) is 507387. Reach out at +1 856 2468306 in case of any issue regarding checkout.</p>',
        leads: ['user@example.com'],
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 422)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.match(json.error, /Content quality gate failed/i)
  } finally {
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
  }
})

test('Blast API route: blocks start with 422 when Google Postmaster spam rate >= 0.3% or reputation is BAD', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const { recordPostmasterMetrics } = await import('@/lib/server/postmaster-service')

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD

  try {
    await recordPostmasterMetrics({
      domain: 'getgatewaysglobal.com',
      reputation: 'MEDIUM',
      userReportedSpamRate: 0.0045, // 0.45% >= 0.3% ceiling
    })
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'hello@getgatewaysglobal.com'
    process.env.SMTP_PASSWORD = 'secret-password'

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'postmaster-gate-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-pm-1',
        action: 'start',
        from_email: 'hello@getgatewaysglobal.com',
        subject: 'Quick question for {{company}}',
        bodyTemplate: '<p>Hi {{firstName}}, would you be open to a quick chat next week? <a href="{{UnsubscribeURL}}">Unsubscribe</a></p>',
        leads: ['user@example.com'],
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 422)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.match(json.error, /Postmaster/i)
  } finally {
    await recordPostmasterMetrics({
      domain: 'getgatewaysglobal.com',
      reputation: 'UNKNOWN',
      userReportedSpamRate: null,
    })
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
  }
})

test('Blast API route: blocks start with 422 when DNS authentication or PTR check fails', async () => {
  clearRateLimitMemoryStore()
  const POST = await getPost()
  const { _setDnsPreflightForTesting } = await import('@/lib/readiness-check')

  const origHost = process.env.SMTP_HOST
  const origUser = process.env.SMTP_USER
  const origPass = process.env.SMTP_PASSWORD

  try {
    _setDnsPreflightForTesting(async () => ({
      dnsValid: false,
      dnsReason: 'DMARC not found in DNS for getgatewaysglobal.com.',
      ptrValid: true,
    }))
    process.env.SMTP_HOST = 'mx.gateways.global'
    process.env.SMTP_USER = 'hello@getgatewaysglobal.com'
    process.env.SMTP_PASSWORD = 'secret-password'

    const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'dns-gate-tester',
      },
      body: JSON.stringify({
        campaignId: 'camp-dns-1',
        action: 'start',
        from_email: 'hello@getgatewaysglobal.com',
        subject: 'Quick question for {{company}}',
        bodyTemplate: '<p>Hi {{firstName}}, would you be open to a quick chat next week? <a href="{{UnsubscribeURL}}">Unsubscribe</a></p>',
        leads: ['user@example.com'],
      }),
    })

    const res = await POST(req)
    assert.equal(res.status, 422)
    const json = await res.json()
    assert.equal(json.ok, false)
    assert.match(json.error, /DMARC not found/i)
  } finally {
    _setDnsPreflightForTesting(null)
    process.env.SMTP_HOST = origHost
    process.env.SMTP_USER = origUser
    process.env.SMTP_PASSWORD = origPass
  }
})
