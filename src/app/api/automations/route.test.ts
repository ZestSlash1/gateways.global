import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { _resetAutomationRunsForTesting } from '@/lib/server/automation-runs'
import { GET } from './route'

test('automation health is limited to operators and preserves handler receipts', async () => {
  _resetAutomationRunsForTesting([{
    job_id: 'bounce-guard', job_name: 'Guard', status: 'ok', last_run_at: new Date().toISOString(),
  }])
  const request = (role: string) => new NextRequest('http://localhost/api/automations', {
    headers: { 'x-test-role': role },
  })
  assert.equal((await GET(request('viewer'))).status, 403)
  const response = await GET(request('operator'))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  const result = await response.json()
  assert.equal(result.runs['bounce-guard'].status, 'ok')
  assert.equal(result.jobs.length, 6)
  assert.ok(Array.isArray(result.alerts))
})
