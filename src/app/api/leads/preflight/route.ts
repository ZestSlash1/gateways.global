import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { disposableRules } from '@/lib/server/disposable-feed'
import { inspectDomain } from '@/lib/server/domain-mx-check'
import { checkTypoDomain } from '@/lib/typo-domain-check'
import { filterSuppressed } from '@/lib/suppression'
import { batchVerifyWithReacher, ReacherVerificationResult } from '@/lib/server/reacher-client'

const MAX_DOMAINS_PER_REQUEST = 5000
const MAX_EMAILS_PER_REQUEST = 50000
const DOMAIN_CHECK_CONCURRENCY = 40

export interface DomainPreflightResult {
  domain: string
  route: string
  mailHost: string
  disposable: boolean
  mailServerStatus: 'ok' | 'no-mail-server'
  isTypoDomain: boolean
  typoOf?: string
}

/**
 * Domain-level checks (MX resolution, typo-domain matching) plus a
 * suppression-list cross-check for the leads preflight audit. Domain checks
 * run server-side because DNS resolution isn't available in the browser -
 * see design.md's "Server endpoint, not purely client-side" decision.
 * Matches the RBAC level of the existing suppression-check route (viewer),
 * since this is a read-only check with no side effects.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const rawBody = await request.json().catch(() => ({}))

  const domains: string[] = Array.isArray(rawBody?.domains)
    ? Array.from(
        new Set<string>(
          rawBody.domains
            .filter((d: unknown): d is string => typeof d === 'string')
            .map((d: string) => d.toLowerCase().trim())
            .filter((d: string) => d.length > 0)
        )
      )
    : []

  const emails: string[] = Array.isArray(rawBody?.emails)
    ? rawBody.emails.filter((e: unknown): e is string => typeof e === 'string')
    : []

  const suppressionDomain =
    typeof rawBody?.suppressionDomain === 'string' ? rawBody.suppressionDomain : 'gateways.global'

  if (domains.length === 0 && emails.length === 0) {
    return NextResponse.json({ results: [], suppressed: [] })
  }

  if (domains.length > MAX_DOMAINS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Too many domains in a single request (max ${MAX_DOMAINS_PER_REQUEST})` },
      { status: 400 }
    )
  }

  if (emails.length > MAX_EMAILS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Too many emails in a single request (max ${MAX_EMAILS_PER_REQUEST})` },
      { status: 400 }
    )
  }

  try {
    const [results, suppressionResult] = await Promise.all([
      checkDomains(domains),
      emails.length > 0
        ? filterSuppressed(suppressionDomain, emails)
        : Promise.resolve({ sendable: [], suppressed: [] }),
    ])

    let mailboxVerifications: ReacherVerificationResult[] = []
    let reacherActive = false
    const reacherUrl = process.env.REACHER_API_URL

    const shouldVerifyMailboxes =
      Boolean(reacherUrl) && rawBody?.verifyMailboxes !== false

    if (shouldVerifyMailboxes && emails.length > 0) {
      const suppressedSet = new Set(suppressionResult.suppressed.map((s) => s.email.toLowerCase()))
      const deadDomains = new Set(
        results
          .filter((r) => r.mailServerStatus === 'no-mail-server' || r.isTypoDomain)
          .map((r) => r.domain.toLowerCase())
      )

      const candidateEmails = emails.filter((email: string) => {
        const clean = email.toLowerCase().trim()
        if (suppressedSet.has(clean)) return false
        const domain = clean.split('@')[1]
        if (domain && deadDomains.has(domain)) return false
        return true
      })

      if (candidateEmails.length > 0) {
        try {
          mailboxVerifications = await batchVerifyWithReacher(candidateEmails, reacherUrl)
          reacherActive = true
        } catch (reacherErr) {
          console.warn('[leads-preflight] Reacher batch verification failed, continuing without mailbox verification:', reacherErr)
        }
      }
    }

    return NextResponse.json({
      results,
      suppressed: suppressionResult.suppressed,
      mailboxVerifications,
      reacherActive,
    })
  } catch (err) {
    console.error('[leads-preflight] Preflight check failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Leads preflight check failed' },
      { status: 500 }
    )
  }
}

async function checkDomains(domains: string[]): Promise<DomainPreflightResult[]> {
  const results: DomainPreflightResult[] = []
  const rules = domains.length ? await disposableRules() : new Set<string>()
  for (let i = 0; i < domains.length; i += DOMAIN_CHECK_CONCURRENCY) {
    const batch = domains.slice(i, i + DOMAIN_CHECK_CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async (domain): Promise<DomainPreflightResult> => {
        const [report, typo] = await Promise.all([
          inspectDomain(domain),
          Promise.resolve(checkTypoDomain(domain)),
        ])
        return {
          domain,
          ...report,
          disposable: rules.has(domain),
          mailServerStatus: report.route === 'none' ? 'no-mail-server' : 'ok',
          isTypoDomain: typo.isTypo,
          typoOf: typo.typoOf,
        }
      })
    )
    results.push(...batchResults)
  }
  return results
}
