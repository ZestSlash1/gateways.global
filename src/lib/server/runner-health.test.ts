import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runnerAlerts, runnerHealth } from './runner-health'

const now = Date.parse('2026-12-20T00:07:10Z')
const stamp = (minutes = 0) => new Date(now - minutes * 60000).toISOString()

test('separates missing, idle, overdue and interrupted workers, including the 00:05 UTC daily tick', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dispatch-health-'))
  t.after(async () => {
    for (const name of await readdir(dir)) await unlink(join(dir, name))
    await rmdir(dir)
  })
  const save = async (id: string, state: string, ago: number) => {
    const record = { id, state, attempts: 2, detail: 'Fixture', startedAt: stamp(ago), updatedAt: stamp(ago), lastFailure: null }
    await writeFile(join(dir, id + '.json'), JSON.stringify(record))
  }
  await save('bounce-guard', 'running', 4)
  await save('warmup-advance', 'ok', 1442)
  await save('resume-blasts', 'failed', 1)
  await save('inbox-placement-scan', 'idle', 7)
  await save('process-bounces', 'ok', 7)
  const runs = { 'resume-blasts': { job_id: 'resume-blasts', job_name: 'manual', last_run_at: stamp(), status: 'ok' } }
  const beforeGrace = await runnerHealth(runs, now - 60000, dir)
  assert.equal(beforeGrace.find(job => job.id === 'warmup-advance')?.state, 'ok')
  const jobs = await runnerHealth(runs, now, dir)
  assert.deepEqual(Object.fromEntries(jobs.map(job => [job.id, job.state])), {
    'reconcile-verifications': 'missing',
    'bounce-guard': 'stale',
    'resume-blasts': 'failed',
    'inbox-placement-scan': 'idle',
    'process-bounces': 'ok',
    'warmup-advance': 'stale',
  })
  assert.equal(runnerAlerts(jobs).length, 4)
  await save('resume-blasts', 'running', 0)
  await writeFile(join(dir, 'process-bounces.json'), 'sensitive malformed report')
  const update = await runnerHealth(runs, now, dir)
  assert.equal(update.find(job => job.id === 'resume-blasts')?.state, 'running')
  assert.equal(update.find(job => job.id === 'process-bounces')?.state, 'missing')
  assert.doesNotMatch(JSON.stringify(update), /sensitive/)
})
