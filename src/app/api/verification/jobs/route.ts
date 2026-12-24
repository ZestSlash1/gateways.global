import { NextRequest } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { getMailboxVerifier } from '@/lib/server/mailbox-verifier'
import { listVerificationJobs, supabaseVerificationStore as store } from '@/lib/server/mailbox-verification-store'
import { pollVerificationJob, startListVerification } from '@/lib/server/mailbox-verification-service'
import { z } from 'zod'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  try {
    const jobs = await listVerificationJobs()
    return Response.json({ jobs }, { headers: { 'cache-control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'Verification queue unavailable' }, { status: 503 })
  }
}

const actionSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(['review', 'pause', 'resume', 'cancel', 'retry', 'sync']),
  provider: z.enum(['smtp-checker', 'zerobounce']).optional(),
  confirmPaid: z.boolean().optional(),
})

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, 'operator')
  if (auth.errorResponse) return auth.errorResponse
  const input = actionSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ error: 'Invalid job action' }, { status: 400 })
  const { id, action, confirmPaid } = input.data
  try {
    const job = await store.getJob(id)
    if (!job) return Response.json({ error: 'Unknown job' }, { status: 404 })
    if (action === 'review') return Response.json({ emails: job.emails }, { headers: { 'Cache-Control': 'private, no-store' } })
    const provider = getMailboxVerifier(action === 'retry' ? input.data.provider ?? job.provider : job.provider)
    if (!provider) return Response.json({ error: 'Provider is not configured' }, { status: 409 })
    if (action === 'retry') {
      if (!['failed', 'cancelled', 'completed'].includes(job.status)) return Response.json({ error: 'Job is still active' }, { status: 409 })
      if (provider.name === 'zerobounce' && !confirmPaid) return Response.json({ error: 'Paid confirmation required' }, { status: 400 })
      const result = await startListVerification(job.emails, job.label || undefined, { store, provider }, { retryUnknown: true })
      return Response.json({ submitted: result.pending, reused: result.verdicts.length, excluded: result.excluded.length, errors: result.errors })
    }
    if (action !== 'sync') {
      if (!provider.control || !['running', 'paused'].includes(job.status)) {
        return Response.json({ error: 'This job cannot be controlled' }, { status: 409 })
      }
      await provider.control(job.providerTaskId, action)
    }
    return Response.json({ job: await pollVerificationJob(id, { store, provider }) })
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : 'Job action failed' }, { status: 502 })
  }
}
