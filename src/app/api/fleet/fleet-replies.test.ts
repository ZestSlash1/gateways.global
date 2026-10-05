import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET, POST } from './replies/route'

describe('/api/fleet/replies route', () => {
  it('requires operator authentication for GET', async () => {
    const req = new NextRequest('http://localhost:3000/api/fleet/replies')
    const res = await GET(req)
    // Without auth cookie or header, expect 401
    assert.equal(res.status, 401)
  })

  it('requires operator authentication for POST', async () => {
    const req = new NextRequest('http://localhost:3000/api/fleet/replies', {
      method: 'POST',
      body: JSON.stringify({ proposalId: 'p-1', action: 'approve' }),
    })
    const res = await POST(req)
    assert.equal(res.status, 401)
  })
})
