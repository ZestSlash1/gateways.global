import { NextRequest } from 'next/server'
import { recordAutomationRun, withAutomationLock } from '@/lib/server/automation-runs'
import { getMailboxVerifier } from '@/lib/server/mailbox-verifier'
import { listVerificationJobs, supabaseVerificationStore as store } from '@/lib/server/mailbox-verification-store'
import { pollVerificationJob } from '@/lib/server/mailbox-verification-service'

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim() || process.env.CRON_API_KEY?.trim()
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return withAutomationLock('reconcile-verifications', reconcile)
}

async function reconcile() {
  const counts = { active: 0, completed: 0, failed: 0 }
  try {
    const jobs = await listVerificationJobs(true)
    counts.active = jobs.length
    for (const job of jobs) {
      if (job.status === 'submitting') {
        if (job.error || Date.parse(job.createdAt) < Date.now() - 300000) counts.failed++
        continue
      }
      try {
        const state = await pollVerificationJob(job.id, { store, provider: getMailboxVerifier(job.provider) })
        if (!state || state.error || state.status === 'failed') counts.failed++
        if (state?.status === 'completed') counts.completed++
      } catch {
        counts.failed++
        await store.updateJob(job.id, { error: 'Could not synchronize with the verifier. Automatic retry in five minutes.' }, job.status)
          .catch(() => undefined)
      }
    }
  } catch {
    counts.failed++
  }
  const ok = !counts.failed
  await recordAutomationRun('reconcile-verifications', 'Verification results', ok ? 'ok' : 'failed', counts)
  return Response.json({ ok, ...counts }, { status: ok ? 200 : 503 })
}
