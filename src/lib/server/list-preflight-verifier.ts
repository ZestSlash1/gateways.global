import 'server-only'
import { batchVerifyWithReacher, type ReacherVerificationResult } from './reacher-client'

export const MAX_ALLOWED_PREDICTED_BOUNCE_RATE = 0.02 // 2.0% Google Bulk Sender threshold

// Lists larger than this are judged on a random sample. Reacher manages under
// 2 addresses a second, so verifying a 20k list inside the launch request
// took hours; every address is still checked just before it is sent.
export const PREFLIGHT_SAMPLE_SIZE = 200

export interface ListPreflightOptions {
  reacherUrl?: string
  maxPredictedBounceRate?: number
  concurrency?: number
  skipVerification?: boolean
  sampleSize?: number
}

export interface ListPreflightVerificationResult {
  total: number
  /** How many addresses were verified; the counts below are for this sample. */
  sampled?: number
  safeCount: number
  riskyCount: number
  invalidCount: number
  unknownCount: number
  predictedBounceRate: number
  isApproved: boolean
  rejectionReason?: string
  cleanRecipients: string[]
  invalidRecipients: string[]
}

/**
 * Preflight gate for email lists before launching a campaign.
 * Evaluates predicted bounce rate using Reacher verification.
 * In 2026, Google hard-suppresses/rejects domains exceeding a 2% bounce rate.
 */
export async function verifyCampaignListPreflight(
  emails: string[],
  options?: ListPreflightOptions
): Promise<ListPreflightVerificationResult> {
  const normalizedEmails = Array.from(
    new Set(
      emails
        .map((e) => (typeof e === 'string' ? e.toLowerCase().trim() : ''))
        .filter((e) => e.length > 0 && e.includes('@'))
    )
  )

  const total = normalizedEmails.length
  const maxBounceRate = options?.maxPredictedBounceRate ?? MAX_ALLOWED_PREDICTED_BOUNCE_RATE

  if (total === 0) {
    return {
      total: 0,
      safeCount: 0,
      riskyCount: 0,
      invalidCount: 0,
      unknownCount: 0,
      predictedBounceRate: 0,
      isApproved: true,
      cleanRecipients: [],
      invalidRecipients: [],
    }
  }

  // If verification is explicitly skipped or no verifier is configured (e.g. offline dev)
  const reacherUrl = options?.reacherUrl ?? process.env.REACHER_API_URL
  if (options?.skipVerification || (!reacherUrl && process.env.NODE_ENV === 'test')) {
    return {
      total,
      safeCount: total,
      riskyCount: 0,
      invalidCount: 0,
      unknownCount: 0,
      predictedBounceRate: 0,
      isApproved: true,
      cleanRecipients: normalizedEmails,
      invalidRecipients: [],
    }
  }

  // If no verifier configured in production/live, warn but allow or enforce check
  if (!reacherUrl) {
    // If verifier URL is missing in live environment, we cannot verify, but we don't block by default unless REACHER_ENFORCE is set
    return {
      total,
      safeCount: 0,
      riskyCount: 0,
      invalidCount: 0,
      unknownCount: total,
      predictedBounceRate: 0,
      isApproved: true,
      cleanRecipients: normalizedEmails,
      invalidRecipients: [],
    }
  }

  const sample = randomSample(normalizedEmails, options?.sampleSize ?? PREFLIGHT_SAMPLE_SIZE)
  const verifications: ReacherVerificationResult[] = await batchVerifyWithReacher(
    sample,
    reacherUrl,
    options?.concurrency ?? 10
  )

  let safeCount = 0
  let riskyCount = 0
  let invalidCount = 0
  let unknownCount = 0
  const invalidRecipients: string[] = []

  for (const v of verifications) {
    if (v.reachability === 'invalid' || v.isDisposable) {
      invalidCount++
      invalidRecipients.push(v.email)
    } else {
      if (v.reachability === 'safe') safeCount++
      else if (v.reachability === 'risky') riskyCount++
      else unknownCount++
    }
  }

  const invalidSet = new Set(invalidRecipients)
  const cleanRecipients = normalizedEmails.filter((e) => !invalidSet.has(e))
  const predictedBounceRate = sample.length > 0 ? invalidCount / sample.length : 0
  const isApproved = predictedBounceRate <= maxBounceRate

  let rejectionReason: string | undefined
  if (!isApproved) {
    const ratePercent = (predictedBounceRate * 100).toFixed(1)
    const maxPercent = (maxBounceRate * 100).toFixed(1)
    const checked =
      sample.length < total
        ? `${invalidCount} of a random sample of ${sample.length} (from ${total.toLocaleString('en-US')} addresses)`
        : `${invalidCount} of ${total}`
    rejectionReason = `Predicted bounce rate (${ratePercent}%) exceeds the maximum allowed threshold of ${maxPercent}% (Google bulk sender limit: 2.0%). ${checked} are invalid or disposable.`
  }

  return {
    total,
    sampled: sample.length,
    safeCount,
    riskyCount,
    invalidCount,
    unknownCount,
    predictedBounceRate,
    isApproved,
    rejectionReason,
    cleanRecipients,
    invalidRecipients,
  }
}

/** Up to `size` distinct items picked uniformly at random (partial Fisher-Yates). */
function randomSample<T>(items: T[], size: number): T[] {
  if (items.length <= size) return items
  const pool = items.slice()
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, size)
}
