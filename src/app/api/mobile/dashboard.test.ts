import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET } from './dashboard/route'

describe('Mobile Dashboard Aggregation API (/api/mobile/dashboard)', () => {
  it('rejects unauthenticated requests with 401 in production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/mobile/dashboard')
      const res = await GET(req)
      assert.strictEqual(res.status, 401)
      const data = await res.json()
      assert.strictEqual(data.code, 'UNAUTHORIZED')
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('aggregates cold-start data for an authenticated viewer', async () => {
    const req = new NextRequest('http://localhost:3000/api/mobile/dashboard?mock=true', {
      headers: {
        'x-test-role': 'viewer',
        'x-test-user-id': 'mobile-viewer-99',
        'x-test-email': 'viewer@gateways.global',
      },
    })

    const res = await GET(req)
    assert.strictEqual(res.status, 200)
    const body = await res.json()

    assert.strictEqual(body.ok, true)
    assert.strictEqual(body.role, 'viewer')
    assert.strictEqual(body.user.id, 'mobile-viewer-99')
    assert.strictEqual(body.user.role, 'viewer')

    // 1. Send readiness
    assert.ok(body.readiness, 'Readiness should be present')
    assert.ok(
      body.readiness.status === 'green' ||
        body.readiness.status === 'yellow' ||
        body.readiness.status === 'red'
    )
    assert.ok(typeof body.readiness.headline === 'string')

    // 2. Active running campaign count & auto-paused alerts
    assert.strictEqual(typeof body.activeRunningCount, 'number')
    assert.ok(Array.isArray(body.autoPausedAlerts))

    // 3. Recent KPI totals (sends, bounces, open rate)
    assert.ok(body.kpis, 'KPIs should be present')
    assert.strictEqual(typeof body.kpis.totalSent, 'number')
    assert.strictEqual(typeof body.kpis.totalBounces, 'number')
    assert.ok(
      body.kpis.openRate === null || typeof body.kpis.openRate === 'number'
    )
    assert.ok(
      body.kpis.bounceRate === null || typeof body.kpis.bounceRate === 'number'
    )
  })

  it('reflects operator and admin roles correctly', async () => {
    const req = new NextRequest('http://localhost:3000/api/mobile/dashboard?mock=true', {
      headers: {
        'x-test-role': 'operator',
        'x-test-user-id': 'op-77',
      },
    })

    const res = await GET(req)
    assert.strictEqual(res.status, 200)
    const body = await res.json()
    assert.strictEqual(body.role, 'operator')
    assert.strictEqual(body.user.role, 'operator')
  })
})
