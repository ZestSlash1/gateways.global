import { describe, it, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { findOpenDotsRoute, isAllowedOpenDotsRoute } from '@/lib/server/opendots-proxy'
import { GET as proxyGet, POST as proxyPost, PUT as proxyPut } from '@/app/api/agents/opendots/[...path]/route'
import { GET as listGet } from '@/app/api/agents/proposals/route'
import { POST as bridgePost } from '@/app/api/webhooks/agent-bridge/proposals/route'
import { GET as overviewGet } from '@/app/api/webhooks/agent-bridge/overview/route'

const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) })
const env = { ...process.env }
const realFetch = globalThis.fetch

afterEach(() => {
  process.env = { ...env }
  globalThis.fetch = realFetch
})

describe('OpenDots proxy allowlist', () => {
  it('exposes reads, turns, Dot management, and automations', () => {
    assert.equal(isAllowedOpenDotsRoute('GET', 'workspace'), true)
    assert.equal(isAllowedOpenDotsRoute('GET', 'spaces/abc/pages/p1'), true)
    assert.equal(isAllowedOpenDotsRoute('POST', 'conduit/turn'), true)
    assert.equal(isAllowedOpenDotsRoute('POST', 'dots'), true)
    assert.equal(isAllowedOpenDotsRoute('PUT', 'dots/abc'), true)
    assert.equal(isAllowedOpenDotsRoute('PUT', 'conduit/dots/abc/model'), true)
    assert.equal(isAllowedOpenDotsRoute('POST', 'conduit/automations'), true)
    assert.equal(isAllowedOpenDotsRoute('POST', 'tasks/t1/actions'), true)
    assert.equal(isAllowedOpenDotsRoute('DELETE', 'memories/m1'), true)
  })

  it('keeps computer control, the runtime, and traversal out', () => {
    assert.equal(isAllowedOpenDotsRoute('POST', 'dots/abc/computer/start'), false)
    assert.equal(isAllowedOpenDotsRoute('POST', 'dots/abc/computer/actions'), false)
    assert.equal(isAllowedOpenDotsRoute('POST', 'dots/abc/computer/take'), false)
    assert.equal(isAllowedOpenDotsRoute('GET', 'copilotkit/info'), false)
    assert.equal(isAllowedOpenDotsRoute('GET', 'spaces/../settings/pages'), false)
    assert.equal(isAllowedOpenDotsRoute('POST', 'workspace'), false)
    assert.equal(isAllowedOpenDotsRoute('DELETE', 'dots/abc'), false)
    assert.equal(isAllowedOpenDotsRoute('POST', 'conversations'), false)
  })

  it('requires an admin to configure and an operator to read or run', () => {
    assert.equal(findOpenDotsRoute('GET', 'conduit/automations')?.role, 'operator')
    assert.equal(findOpenDotsRoute('POST', 'tasks/t1/actions')?.role, 'operator')
    for (const [method, path] of [
      ['POST', 'dots'],
      ['PUT', 'dots/abc'],
      ['PUT', 'conduit/dots/abc/model'],
      ['PATCH', 'settings'],
      ['POST', 'conduit/automations'],
      ['PUT', 'tasks/t1/schedule'],
      ['DELETE', 'memories/m1'],
    ]) {
      assert.equal(findOpenDotsRoute(method, path)?.role, 'admin', `${method} ${path}`)
    }
  })
})

describe('/api/agents/opendots proxy', () => {
  it('requires an operator', async () => {
    const res = await proxyGet(
      new NextRequest('http://localhost:3000/api/agents/opendots/workspace', { headers: { 'x-test-role': 'viewer' } }),
      ctx(['workspace'])
    )
    assert.equal(res.status, 403)
  })

  it('refuses Dot edits from an operator before reaching OpenDots', async () => {
    process.env.OPENDOTS_URL = 'http://127.0.0.1:4310'
    process.env.OPENDOTS_OWNER_TOKEN = 'o'.repeat(48)
    let called = false
    globalThis.fetch = (async () => {
      called = true
      return new Response('{}')
    }) as unknown as typeof fetch
    const res = await proxyPut(
      new NextRequest('http://localhost:3000/api/agents/opendots/dots/dot-1', {
        method: 'PUT',
        headers: { 'x-test-role': 'operator', 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'X', instructions: 'Do things.', researchAllowed: false, memoryAllowed: false }),
      }),
      ctx(['dots', 'dot-1'])
    )
    assert.equal(res.status, 403)
    assert.equal(called, false)
  })

  it('reports missing configuration instead of failing silently', async () => {
    delete process.env.OPENDOTS_URL
    delete process.env.OPENDOTS_OWNER_TOKEN
    const res = await proxyGet(
      new NextRequest('http://localhost:3000/api/agents/opendots/workspace', { headers: { 'x-test-role': 'operator' } }),
      ctx(['workspace'])
    )
    assert.equal(res.status, 503)
  })

  it('injects the owner token server-side and never forwards browser origin or cookies', async () => {
    process.env.OPENDOTS_URL = 'http://127.0.0.1:4310/'
    process.env.OPENDOTS_OWNER_TOKEN = 'o'.repeat(48)
    let seen: { url: string; init: RequestInit } | undefined
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ threadId: 't1', text: 'done' }), { status: 200 })
    }) as typeof fetch
    const res = await proxyPost(
      new NextRequest('http://localhost:3000/api/agents/opendots/conduit/turn', {
        method: 'POST',
        headers: {
          'x-test-role': 'operator',
          'x-test-user-id': 'proxy-test-user',
          origin: 'https://evil.example',
          cookie: 'sb-access-token=secret',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ dotId: 'dot-1', prompt: 'Summarize today.' }),
      }),
      ctx(['conduit', 'turn'])
    )
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { threadId: 't1', text: 'done' })
    assert.equal(seen?.url, 'http://127.0.0.1:4310/api/conduit/turn')
    const headers = seen?.init.headers as Record<string, string>
    assert.equal(headers.Authorization, `Bearer ${'o'.repeat(48)}`)
    assert.equal(Object.keys(headers).some((h) => /origin|cookie/i.test(h)), false)
  })

  it('returns 404 for endpoints that are not allowlisted, without calling OpenDots', async () => {
    process.env.OPENDOTS_URL = 'http://127.0.0.1:4310'
    process.env.OPENDOTS_OWNER_TOKEN = 'o'.repeat(48)
    let called = false
    globalThis.fetch = (async () => {
      called = true
      return new Response('{}')
    }) as typeof fetch
    const res = await proxyPost(
      new NextRequest('http://localhost:3000/api/agents/opendots/dots/d1/computer/start', {
        method: 'POST',
        headers: { 'x-test-role': 'admin', 'x-test-user-id': 'proxy-test-admin', 'content-type': 'application/json' },
        body: '{}',
      }),
      ctx(['dots', 'd1', 'computer', 'start'])
    )
    assert.equal(res.status, 404)
    assert.equal(called, false)
  })
})

describe('/api/agents/proposals', () => {
  it('is operator-only', async () => {
    const res = await listGet(
      new NextRequest('http://localhost:3000/api/agents/proposals', { headers: { 'x-test-role': 'viewer' } })
    )
    assert.equal(res.status, 403)
  })
})

describe('/api/webhooks/agent-bridge', () => {
  const token = 'b'.repeat(40)
  const bridgeRequest = (body: unknown, auth = `Bearer ${token}`) =>
    new NextRequest('http://localhost:3000/api/webhooks/agent-bridge/proposals', {
      method: 'POST',
      headers: { authorization: auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  it('rejects calls without the bridge token, including user sessions', async () => {
    process.env.CONDUIT_AGENT_BRIDGE_TOKEN = token
    assert.equal((await bridgePost(bridgeRequest({}, 'Bearer wrong'))).status, 401)
    const asOperator = new NextRequest('http://localhost:3000/api/webhooks/agent-bridge/overview', {
      headers: { 'x-test-role': 'admin' },
    })
    assert.equal((await overviewGet(asOperator)).status, 401)
  })

  it('refuses actions outside the allowlist before touching the database', async () => {
    process.env.CONDUIT_AGENT_BRIDGE_TOKEN = token
    const res = await bridgePost(
      bridgeRequest({
        dotId: 'dot-1',
        dotName: 'Scout',
        action: { type: 'blast_start', campaignId: '7d9c2c3e-0d3a-4b6e-9a51-3f1a2b4c5d6e' },
        rationale: 'Leads look ready to send now.',
      })
    )
    assert.equal(res.status, 400)
  })
})
