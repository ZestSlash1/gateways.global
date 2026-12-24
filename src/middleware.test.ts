import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

function createMockJwt(role: string, expiresInSeconds?: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'test-user-id',
      email: `${role}@gateways.global`,
      app_metadata: { role },
      ...(expiresInSeconds === undefined ? {} : { exp: Math.floor(Date.now() / 1000) + expiresInSeconds }),
    })
  ).toString('base64url')
  return `${header}.${payload}.mock-sig`
}

describe('Middleware session renewal', () => {
  const saved = {
    nodeEnv: process.env.NODE_ENV,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    fetch: globalThis.fetch,
  }
  let calls: Array<{ url: string; refreshToken: string }>
  let reply: () => Response

  beforeEach(() => {
    ;(process.env as any).NODE_ENV = 'production'
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.example.test'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    calls = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), refreshToken: JSON.parse(String(init?.body)).refresh_token })
      return reply()
    }) as typeof fetch
  })

  afterEach(() => {
    ;(process.env as any).NODE_ENV = saved.nodeEnv
    process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved.anon
    globalThis.fetch = saved.fetch
  })

  const renewedWith = (accessToken: string, refreshToken: string) => () =>
    new Response(JSON.stringify({ access_token: accessToken, refresh_token: refreshToken, expires_in: 3600 }), {
      status: 200,
    })

  it('swaps the refresh cookie for a new token once the access cookie has expired', async () => {
    const fresh = createMockJwt('admin', 3600)
    reply = renewedWith(fresh, 'refresh-after-expiry-2')
    // The browser drops the access cookie when it expires; only the refresh cookie is sent.
    const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
      headers: { cookie: 'sb-refresh-token=refresh-after-expiry-1' },
    })
    const res = await middleware(req)

    assert.strictEqual(res.status, 200)
    assert.strictEqual(calls.length, 1)
    assert.ok(calls[0].url.endsWith('/auth/v1/token?grant_type=refresh_token'))
    assert.strictEqual(calls[0].refreshToken, 'refresh-after-expiry-1')
    assert.strictEqual(res.cookies.get('sb-access-token')?.value, fresh)
    assert.strictEqual(res.cookies.get('sb-refresh-token')?.value, 'refresh-after-expiry-2')
    // The route handler behind the middleware sees the new token in this same request.
    assert.ok(res.headers.get('x-middleware-request-cookie')?.includes(fresh))
  })

  it('renews a token that is about to expire', async () => {
    reply = renewedWith(createMockJwt('admin', 3600), 'refresh-near-expiry-2')
    const req = new NextRequest('http://localhost:3000/campaigns/new', {
      headers: { cookie: `sb-access-token=${createMockJwt('admin', 30)}; sb-refresh-token=refresh-near-expiry-1` },
    })
    const res = await middleware(req)
    assert.strictEqual(res.status, 200)
    assert.strictEqual(calls.length, 1)
  })

  it('leaves a token with time left alone', async () => {
    reply = () => new Response('unexpected', { status: 500 })
    const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
      headers: { cookie: `sb-access-token=${createMockJwt('admin', 3000)}; sb-refresh-token=refresh-fresh-1` },
    })
    const res = await middleware(req)
    assert.strictEqual(res.status, 200)
    assert.strictEqual(calls.length, 0)
    assert.strictEqual(res.cookies.get('sb-access-token'), undefined)
  })

  it('ends the session when Supabase rejects the refresh token', async () => {
    reply = () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
    const req = new NextRequest('http://localhost:3000/api/leads/preflight', {
      headers: { cookie: 'sb-refresh-token=refresh-revoked-1' },
    })
    const res = await middleware(req)
    // 401 (sign in again), not the old 403 'viewer' response.
    assert.strictEqual(res.status, 401)
    assert.strictEqual(res.cookies.get('sb-access-token')?.value, '')
    assert.strictEqual(res.cookies.get('sb-refresh-token')?.value, '')
  })

  it('shares one refresh between requests that arrive together', async () => {
    reply = renewedWith(createMockJwt('admin', 3600), 'refresh-shared-2')
    const make = () =>
      new NextRequest('http://localhost:3000/api/campaigns', {
        headers: { cookie: 'sb-refresh-token=refresh-shared-1' },
      })
    const [a, b] = await Promise.all([middleware(make()), middleware(make())])
    assert.strictEqual(a.status, 200)
    assert.strictEqual(b.status, 200)
    assert.strictEqual(calls.length, 1)
  })
})

describe('Middleware Role-Based Route Gating', () => {
  it('redirects viewer hitting /campaigns to /visitor', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/campaigns', {
        headers: {
          cookie: `sb-access-token=${createMockJwt('viewer')}`,
        },
      })
      const res = await middleware(req)
      assert.strictEqual(res.status, 307)
      const location = res.headers.get('location')
      assert.ok(location)
      assert.ok(location.endsWith('/visitor'))
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('redirects viewer hitting root / to /visitor', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/', {
        headers: {
          cookie: `sb-access-token=${createMockJwt('viewer')}`,
        },
      })
      const res = await middleware(req)
      assert.strictEqual(res.status, 307)
      const location = res.headers.get('location')
      assert.ok(location)
      assert.ok(location.endsWith('/visitor'))
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('returns 403 Forbidden for viewer hitting /api/campaigns/blast', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: {
          authorization: `Bearer ${createMockJwt('viewer')}`,
        },
      })
      const res = await middleware(req)
      assert.strictEqual(res.status, 403)
      const body = await res.json()
      assert.strictEqual(body.code, 'FORBIDDEN')
      assert.strictEqual(body.requiredRole, 'operator')
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('allows admin and operator full access to /campaigns and /api/campaigns/blast', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'

      // Admin access
      const adminReqPage = new NextRequest('http://localhost:3000/campaigns', {
        headers: { cookie: `sb-access-token=${createMockJwt('admin')}` },
      })
      assert.strictEqual((await middleware(adminReqPage)).status, 200)

      const adminReqApi = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: { authorization: `Bearer ${createMockJwt('admin')}` },
      })
      assert.strictEqual((await middleware(adminReqApi)).status, 200)

      // Operator access
      const opReqPage = new NextRequest('http://localhost:3000/campaigns', {
        headers: { cookie: `sb-access-token=${createMockJwt('operator')}` },
      })
      assert.strictEqual((await middleware(opReqPage)).status, 200)

      const opReqApi = new NextRequest('http://localhost:3000/api/campaigns/blast', {
        headers: { authorization: `Bearer ${createMockJwt('operator')}` },
      })
      assert.strictEqual((await middleware(opReqApi)).status, 200)
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('supports x-test-role header override for viewer in non-production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'test'
      const req = new NextRequest('http://localhost:3000/campaigns', {
        headers: {
          'x-test-role': 'viewer',
        },
      })
      const res = await middleware(req)
      assert.strictEqual(res.status, 307)
      const location = res.headers.get('location')
      assert.ok(location)
      assert.ok(location.endsWith('/visitor'))
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })
})
