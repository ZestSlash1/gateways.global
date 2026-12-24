import test from 'node:test'
import assert from 'node:assert/strict'
import {
  recordAutomationRun,
  getLatestAutomationRuns,
  _resetAutomationRunsForTesting,
  withAutomationLock,
} from './automation-runs'

test('automation-runs: records and retrieves latest execution heartbeats', async () => {
  _resetAutomationRunsForTesting()

  await recordAutomationRun('bounce-guard', 'Bounce circuit breaker', 'ok', { campaignsChecked: 3 })
  await recordAutomationRun('process-bounces', 'Bounce scanner', 'ok', { messagesSeen: 10 })

  const runs = await getLatestAutomationRuns()

  assert.ok(runs['bounce-guard'])
  assert.equal(runs['bounce-guard'].job_name, 'Bounce circuit breaker')
  assert.equal(runs['bounce-guard'].status, 'ok')
  assert.equal(runs['bounce-guard'].detail?.campaignsChecked, 3)

  assert.ok(runs['process-bounces'])
  assert.equal(runs['process-bounces'].job_name, 'Bounce scanner')
  assert.equal(runs['process-bounces'].status, 'ok')
})

test('in-flight handlers reject overlaps until completion and release the lock on failure', async () => {
  const first = withAutomationLock('task', async () => {
    const overlap = await withAutomationLock('task', async () => new Response())
    assert.equal(overlap.status, 409)
    const independent = await withAutomationLock('other', async () => new Response())
    assert.equal(independent.status, 200)
    throw new Error('interrupted')
  })
  await assert.rejects(first, /interrupted/)
  const next = await withAutomationLock('task', async () => new Response())
  assert.equal(next.status, 200)
})

test('automation-runs: updates existing job record on next execution', async () => {
  _resetAutomationRunsForTesting()

  await recordAutomationRun('resume-blasts', 'Stalled blast resume', 'ok', { campaignsResumed: 0 })
  const firstRuns = await getLatestAutomationRuns()
  const firstTime = firstRuns['resume-blasts'].last_run_at

  await new Promise((resolve) => setTimeout(resolve, 10))

  await recordAutomationRun('resume-blasts', 'Stalled blast resume', 'ok', { campaignsResumed: 2 })
  const secondRuns = await getLatestAutomationRuns()
  const secondTime = secondRuns['resume-blasts'].last_run_at

  assert.notEqual(firstTime, secondTime)
  assert.equal(secondRuns['resume-blasts'].detail?.campaignsResumed, 2)
})
