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
  // Ignore
}

import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { clearRateLimitMemoryStore } from '@/app/api/_lib/rate-limit'
import {
  buildListUnsubscribeHeaders,
  buildUnsubscribeUrl,
  decodeEmailParam,
  getPublicBaseUrl,
  verifyUnsubscribeToken,
} from './unsubscribe-link'

beforeEach(() => {
  process.env.UNSUBSCRIBE_SECRET = 'test-secret'
  delete process.env.PUBLIC_BASE_URL
  clearRateLimitMemoryStore()
})

test('unsubscribe links point at the host that actually serves the app', () => {
  assert.equal(getPublicBaseUrl(), 'https://mail.gateways.global')
  assert.ok(buildUnsubscribeUrl('a@example.com').startsWith('https://mail.gateways.global/api/unsubscribe?'))

  process.env.PUBLIC_BASE_URL = 'https://dash.example.org/'
  assert.ok(buildUnsubscribeUrl('a@example.com').startsWith('https://dash.example.org/api/unsubscribe?'))
})

test('signed link round-trips and rejects tampering', () => {
  const url = new URL(buildUnsubscribeUrl('Lead@Example.com', 'camp-1'))
  const email = decodeEmailParam(url.searchParams.get('e')!)
  assert.equal(email, 'lead@example.com')
  assert.equal(url.searchParams.get('c'), 'camp-1')
  assert.equal(verifyUnsubscribeToken(email!, url.searchParams.get('t')!), true)
  assert.equal(verifyUnsubscribeToken('someone-else@example.com', url.searchParams.get('t')!), false)
  assert.equal(verifyUnsubscribeToken(email!, 'forged'), false)
})

test('falls back to the legacy ?email= link when no secret is configured', () => {
  delete process.env.UNSUBSCRIBE_SECRET
  const prevCron = process.env.CRON_SECRET
  delete process.env.CRON_SECRET
  try {
    const url = new URL(buildUnsubscribeUrl('a@example.com'))
    assert.equal(url.searchParams.get('email'), 'a@example.com')
    assert.equal(url.searchParams.get('t'), null)
  } finally {
    if (prevCron !== undefined) process.env.CRON_SECRET = prevCron
  }
})

test('List-Unsubscribe headers follow RFC 8058 one-click, HTTPS only', () => {
  const headers = buildListUnsubscribeHeaders('a@example.com', 'camp-1')
  assert.match(headers['List-Unsubscribe'], /^<https:\/\/mail\.gateways\.global\/api\/unsubscribe\?[^>]+>$/)
  assert.equal(headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  assert.ok(!headers['List-Unsubscribe'].includes('mailto:'))
})

test('/api/unsubscribe: one-click POST with a signed link records the suppression', async () => {
  const { POST } = await import('@/app/api/unsubscribe/route')
  const { fetchSuppressedEmails } = await import('@/lib/supabase')
  const url = buildUnsubscribeUrl('oneclick@example.com', 'camp-1').replace('https://mail.gateways.global', 'http://localhost:3000')
  const res = await POST(
    new NextRequest(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
  )
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.email, 'oneclick@example.com')
  // Recorded where sends are gated, with no dependency on Listmonk being reachable
  const suppressed = await fetchSuppressedEmails(['OneClick@example.com'])
  assert.equal(suppressed.get('oneclick@example.com'), 'unsubscribe')
})

test('/api/unsubscribe: forged signature is rejected', async () => {
  const { POST } = await import('@/app/api/unsubscribe/route')
  const url = new URL(buildUnsubscribeUrl('victim@example.com').replace('https://mail.gateways.global', 'http://localhost:3000'))
  url.searchParams.set('t', 'forged')
  const res = await POST(
    new NextRequest(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
  )
  assert.equal(res.status, 400)
})

test('/api/unsubscribe: GET on a signed link only shows a confirm page', async () => {
  const { GET } = await import('@/app/api/unsubscribe/route')
  const url = buildUnsubscribeUrl('scanner@example.com').replace('https://mail.gateways.global', 'http://localhost:3000')
  const res = await GET(new NextRequest(url, { method: 'GET' }))
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') || '', /text\/html/)
  const html = await res.text()
  assert.match(html, /<form method="post"/)
  assert.match(html, /scanner@example\.com/)
})

test('sending domains in LINK_DOMAINS get links on their own links.<domain> host', () => {
  process.env.LINK_DOMAINS = 'getgatewaysglobal.com, getgatewaysglobal.net'
  try {
    assert.equal(getPublicBaseUrl('hello@getgatewaysglobal.com'), 'https://links.getgatewaysglobal.com')
    assert.equal(getPublicBaseUrl('team@GetGatewaysGlobal.net'), 'https://links.getgatewaysglobal.net')
    // Unlisted domains (and no mailbox) keep the dashboard host
    assert.equal(getPublicBaseUrl('dispatch@gateways.global'), 'https://mail.gateways.global')
    assert.equal(getPublicBaseUrl(), 'https://mail.gateways.global')
    const headers = buildListUnsubscribeHeaders('a@example.com', 'c1', 'hello@getgatewaysglobal.com')
    assert.match(headers['List-Unsubscribe'], /^<https:\/\/links\.getgatewaysglobal\.com\/api\/unsubscribe\?/)
  } finally {
    delete process.env.LINK_DOMAINS
  }
})

test('filterSuppressed uses the recorded suppression list, not Listmonk', async () => {
  const { insertSuppressionItem } = await import('@/lib/supabase')
  const { filterSuppressed } = await import('@/lib/suppression')
  await insertSuppressionItem({ domain: 'gateways.global', email: 'gone@example.com', reason: 'unsubscribe' })
  // A different sending domain still honors it: opt-outs apply to the sender, not one domain
  const result = await filterSuppressed('getgatewaysglobal.com', ['Gone@example.com', 'fine@example.com'])
  assert.deepEqual(result.sendable, ['fine@example.com'])
  assert.deepEqual(result.suppressed, [{ email: 'Gone@example.com', reason: 'unsubscribe' }])
})

test('registry domains with a proven link host get their own links, alongside LINK_DOMAINS', async () => {
  const { _setRegistryLinkDomainsForTesting, getLinkDomains, getPublicBaseUrl } = await import('./unsubscribe-link')
  const orig = process.env.LINK_DOMAINS
  process.env.LINK_DOMAINS = 'getgatewaysglobal.com'
  try {
    _setRegistryLinkDomainsForTesting(['Fresh-Domain.com', 'getgatewaysglobal.com'])
    assert.deepEqual(getLinkDomains().sort(), ['fresh-domain.com', 'getgatewaysglobal.com'])
    assert.equal(getPublicBaseUrl('hello@fresh-domain.com'), 'https://links.fresh-domain.com')
    _setRegistryLinkDomainsForTesting([])
    assert.notEqual(getPublicBaseUrl('hello@fresh-domain.com'), 'https://links.fresh-domain.com', 'not ready: falls back to the main app')
  } finally {
    _setRegistryLinkDomainsForTesting([])
    if (orig === undefined) delete process.env.LINK_DOMAINS
    else process.env.LINK_DOMAINS = orig
  }
})


test('buildUnsubscribeUrl embeds sending domain (d) and /api/unsubscribe records that domain', async () => {
  const { POST } = await import('@/app/api/unsubscribe/route')
  const rawUrl = buildUnsubscribeUrl('domain-optout@example.com', 'camp-2', 'alex@getgatewaysglobal.net')
  const parsed = new URL(rawUrl)
  assert.equal(parsed.searchParams.get('d'), 'getgatewaysglobal.net')

  const localUrl = rawUrl.replace(/^https:\/\/[^/]+/, 'http://localhost:3000')
  const res = await POST(
    new NextRequest(localUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
  )
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.domain, 'getgatewaysglobal.net')
})
