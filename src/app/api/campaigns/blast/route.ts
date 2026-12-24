import { startListVerification } from '@/lib/server/mailbox-verification-service'
import { supabaseVerificationStore } from '@/lib/server/mailbox-verification-store'
import { allRows } from '@/lib/postgrest'
import { rowsIn } from '@/lib/postgrest'
import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server/auth'
import { blastRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'
import {
  createCampaign,
  startCampaign,
  pauseCampaign,
  cancelCampaign,
  getCampaign,
  type ListmonkCampaign,
  type ListmonkCreateCampaignInput,
} from '@/lib/listmonk'
import { isSmtpConfigured } from '@/lib/server/mailer'
import { dispatchBlastDirect, redistributeMailboxPool } from '@/lib/server/blast-worker'
import { supabase, updateCampaignStatus, updateCampaignRecord, deleteCampaignRecord, fetchLeads } from '@/lib/supabase'
import { checkWarmupAllowed } from '@/lib/warmup-guard'
import { verifyCampaignListPreflight } from '@/lib/server/list-preflight-verifier'
import { scoreCampaignContent, SpamCheckUnavailableError } from '@/lib/server/spam-score'
import { scanContentQuality } from '@/lib/server/content-quality-scanner'
import { evaluatePostmasterReadiness, postmasterLaunchIssue } from '@/lib/server/postmaster-service'
import { evaluateDnsStatus, evaluatePtr, getDnsPreflightOverride } from '@/lib/readiness-check'

async function verifyDomainPreflightGates(domains: string[]): Promise<NextResponse | null> {
  const uniqueDomains = Array.from(new Set(domains.map((d) => d.toLowerCase().trim()).filter(Boolean)))
  const dnsPreflightOverride = getDnsPreflightOverride()
  for (const d of uniqueDomains) {
    // 1. Google Postmaster reputation & spam complaint ceiling (< 0.3%)
    const pm = await evaluatePostmasterReadiness(d)
    const issue = supabase ? postmasterLaunchIssue(pm) : null
    if (issue || pm.status === 'red' || pm.reputation === 'LOW') {
      return NextResponse.json(
        {
          ok: false,
          error: `Postmaster gate blocked sending for ${d}: ${issue || pm.reason || pm.headline}`,
          postmaster: pm,
        },
        { status: 422 }
      )
    }

    // 2. DNS authentication (SPF, DKIM, DMARC) & FCrDNS/PTR
    if (dnsPreflightOverride || supabase) {
      const check = dnsPreflightOverride
        ? await dnsPreflightOverride(d)
        : await Promise.all([evaluateDnsStatus(d), evaluatePtr(d)]).then(([dns, ptr]) => ({
            dnsValid: dns.valid,
            dnsReason: dns.reason,
            ptrValid: ptr.valid,
            ptrReason: ptr.reason,
          }))
      if (!check.dnsValid) {
        return NextResponse.json(
          {
            ok: false,
            error: `DNS authentication gate failed for ${d}: ${check.dnsReason || 'Missing SPF, DKIM, or DMARC record.'}`,
          },
          { status: 422 }
        )
      }
      if (!check.ptrValid) {
        return NextResponse.json(
          {
            ok: false,
            error: `Reverse DNS (FCrDNS/PTR) gate failed for ${d}: ${check.ptrReason || 'PTR record missing or does not match sending IP.'}`,
          },
          { status: 422 }
        )
      }
    }
  }
  return null
}

async function audienceGate(emails: string[]) {
  if (!supabase && process.env.NODE_ENV !== 'production') return null
  const result = await startListVerification(emails, undefined, { store: supabaseVerificationStore, provider: null }, { lookupOnly: true })
  // Suppressions, prior replies and hard bounces are the exclusions that must
  // never be queued, and they're cheap to know up front. Deliverability itself
  // is confirmed per recipient by the blast worker immediately before each send
  // (send-time-verify.ts), which skips or suppresses anything that fails -- so a
  // large or freshly-imported list is allowed through and verified as it drips,
  // instead of being refused wholesale for not being 100% pre-verified (which
  // left campaigns to existing leads, and every resume, unable to start).
  const excluded = result.excluded.length
  const eligible = emails.length - excluded
  if (eligible > 0) return null
  return NextResponse.json({ ok: false, eligible, excluded, total: emails.length,
    error: excluded > 0
      ? `Every recipient is suppressed, has already replied, or hard-bounced (${excluded} of ${emails.length}). Nothing is eligible to send.`
      : 'There are no recipients to send to.' }, { status: 422 })
}

export async function POST(req: NextRequest) {
  // 1. RBAC authentication guard (first statement)
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Request body parsing and validation via Zod
  const rawBody = await req.json().catch(() => ({}))
  const parsed = blastRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const {
    campaignId,
    action = 'start',
    domain = 'gateways.global',
    name,
    subject,
    body,
    bodyTemplate,
    lists = [1],
    template_id,
    from_email,
    fromMailboxes,
    trackOpens,
    leadCount,
    leads: inputLeads,
    recipients: inputRecipients,
    throttling,
  } = parsed.data

  // Rate-limit only the actions that actually dispatch mail (start/resume).
  // pause, cancel, delete and modify must never be throttled -- an operator
  // halting several running campaigns in an emergency used to hit the 5/min
  // campaign_start limit on the sixth click and be unable to stop sending.
  if (action === 'start' || action === 'resume') {
    const rateLimit = await enforceRateLimit(req, 'campaign_start', auth.user.id)
    if (rateLimit.errorResponse) return rateLimit.errorResponse
  }

  // Direct-SMTP path: mailcow is dialed directly for sending campaigns.
  // Listmonk is strictly a suppression/blocklist store, not a sending engine.
  // campaignId here is the Supabase `campaigns` row id.
  if (isSmtpConfigured()) {
    const id = String(campaignId)

    // Every action reports the database result; they all used to answer
    // ok:true whatever happened.
    const failed = (what: string, error?: unknown, status = 500) =>
      NextResponse.json(
        { ok: false, error: `${what}${error instanceof Error ? `: ${error.message}` : ''}` },
        { status }
      )

    if (action === 'delete') {
      const res = await deleteCampaignRecord(id)
      if (!res.ok) return failed('Deleting the campaign failed', res.error)
      return NextResponse.json({ ok: true, campaignId: id, status: 'deleted' })
    }

    if (action === 'modify') {
      const updates: Record<string, any> = {}
      if (name) updates.name = name
      if (subject) updates.subject = subject
      if (bodyTemplate || body) updates.body_template = bodyTemplate || body
      // Status changes go through pause/resume/cancel (setting 'running' here
      // skipped the queue entirely).
      if (throttling) {
        // Merge: campaigns.throttling also holds selectedMailboxes and
        // trackOpens, which the resume worker reads. Replacing the object
        // with just the pacing fields emptied the campaign's mailbox pool.
        if (!supabase) return failed('Supabase is not configured')
        const { data: existing, error: readError } = await supabase
          .from('campaigns')
          .select('throttling')
          .eq('id', id)
          .maybeSingle()
        // A failed read must not save pacing-only throttling over the
        // campaign's mailbox pool.
        if (readError) return failed('Reading the campaign failed', new Error(readError.message))
        if (!existing) return failed('Campaign not found', undefined, 404)
        updates.throttling = { ...((existing.throttling as Record<string, unknown>) || {}), ...throttling }
      }
      const res = await updateCampaignRecord(id, updates)
      if (!res.ok) return failed('Saving the campaign failed', res.error)

      if (
        updates.throttling &&
        Array.isArray((updates.throttling as any).selectedMailboxes) &&
        (updates.throttling as any).selectedMailboxes.length > 0
      ) {
        try {
          await redistributeMailboxPool(id, (updates.throttling as any).selectedMailboxes)
        } catch (queueErr) {
          console.warn('[campaigns/blast] Non-fatal: failed to redistribute queue on modify:', queueErr)
        }
      }

      return NextResponse.json({ ok: true, campaignId: id, status: 'modified' })
    }

    // Resume continues the existing queue (the resume-blasts job drains it
    // under each mailbox's warmup cap). It used to fall through to the start
    // path below, which re-queued every active lead -- duplicate sends.
    if (action === 'resume') {
      // Nothing queued means nothing to resume: "Start Sending" on a draft
      // used to flip it to running, then the resume job marked it completed
      // with 0 sent.
      if (supabase) {
        const { count, error } = await supabase
          .from('blast_queue')
          .select('id', { count: 'exact', head: true })
          .eq('campaign_id', id)
          .eq('status', 'pending')
        if (error) return failed('Checking the queue failed', new Error(error.message))
        if (!count) {
          return failed('This campaign has nothing queued to send. Create a new campaign to send to a list.', undefined, 400)
        }
        const { data: campRow } = await supabase
          .from('campaigns')
          .select('domain, subject, body_template, throttling')
          .eq('id', id)
          .maybeSingle()
        if (!campRow) return failed('Cannot verify campaign settings', undefined, 422)
        const pending = await allRows(supabase.from('blast_queue').select('id,recipient_email').eq('campaign_id', id).eq('status', 'pending'))
        if (pending.error) return failed('Cannot verify queued recipients')
        const audienceError = await audienceGate(pending.data.map(row => row.recipient_email))
        if (audienceError) return audienceError
        if (campRow) {
          const quality = scanContentQuality({
            subject: campRow.subject || '',
            bodyHtml: campRow.body_template || '',
          })
          if (!quality.isSafe) {
            const highIssues = quality.issues.filter((i) => i.severity === 'high').map((i) => i.title)
            return NextResponse.json(
              {
                ok: false,
                error: `Content quality gate failed (grade ${quality.grade}): ${highIssues.join('; ') || quality.issues[0]?.title || 'Unsafe content'}`,
                contentQuality: quality,
              },
              { status: 422 }
            )
          }
          const resumePool: string[] = Array.isArray((campRow.throttling as any)?.selectedMailboxes)
            ? (campRow.throttling as any).selectedMailboxes
            : []
          const resumeDomains = resumePool.length > 0
            ? resumePool.map((m) => String(m).split('@')[1] || '')
            : [campRow.domain || domain]
          const gateError = await verifyDomainPreflightGates(resumeDomains)
          if (gateError) return gateError
        }
      }
      const res = await updateCampaignStatus(id, 'running')
      if (!res.ok) return failed('Resuming the campaign failed')
      return NextResponse.json({ ok: true, campaignId: id, status: 'running' })
    }

    if (action === 'pause' || action === 'cancel') {
      const next = action === 'pause' ? 'paused' : 'completed'
      const res = await updateCampaignStatus(id, next)
      if (!res.ok) return failed(`${action === 'pause' ? 'Pausing' : 'Cancelling'} the campaign failed`)
      return NextResponse.json({ ok: true, campaignId: id, status: next })
    }

    // The whole selected pool sends, each mailbox under its own warmup cap
    // (previously only the first selected mailbox was ever used).
    const pool = Array.from(
      new Set([...(fromMailboxes || []), from_email].filter((m): m is string => Boolean(m)).map((m) => m.toLowerCase()))
    )
    if (pool.length === 0) {
      // Used to fall back to SMTP_USER (dispatch@gateways.global), silently
      // sending the campaign from a mailbox nobody selected.
      return NextResponse.json({ ok: false, error: 'Select at least one sending mailbox.' }, { status: 400 })
    }
    // Paused mailboxes never send; queueing rows on them would strand those recipients.
    if (supabase) {
      const { data: pausedRows, error } = await rowsIn(pool, batch => supabase!.from('mailboxes')
        .select('email').in('email', batch).eq('status', 'paused'))
      if (error) throw new Error('Could not confirm mailbox status: ' + error.message)
      const paused = new Set((pausedRows || []).map((r: { email: string }) => r.email.toLowerCase()))
      for (let i = pool.length - 1; i >= 0; i--) if (paused.has(pool[i])) pool.splice(i, 1)
      if (pool.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'Every selected mailbox is paused. Resume one or pick an active mailbox.' },
          { status: 400 }
        )
      }
    }

    // Normalize any provided recipients/leads
    const explicitRecipients: Array<{
      email: string
      firstName?: string
      lastName?: string
      company?: string
      phone?: string
      customFields?: Record<string, string>
    }> = []

    if (Array.isArray(inputLeads)) {
      for (const item of inputLeads) {
        if (typeof item === 'string') {
          explicitRecipients.push({ email: item })
        } else if (item && typeof item === 'object') {
          explicitRecipients.push({
            email: item.email,
            firstName: item.firstName || item.name,
            lastName: item.lastName,
            company: item.company,
            phone: item.phone,
            customFields: (item.metadata as Record<string, string>) || {},
          })
        }
      }
    } else if (Array.isArray(inputRecipients)) {
      for (const email of inputRecipients) {
        if (typeof email === 'string') {
          explicitRecipients.push({ email })
        }
      }
    }

    // 4. Mandatory Preflight List Verification (Google 2% bulk sender ceiling)
    const rawCandidateEmails = explicitRecipients.length > 0
      ? explicitRecipients.map((r) => r.email)
      : (await fetchLeads(domain)).filter((l) => l.status === 'active').map((l) => l.email)

    let verifiedRecipients = explicitRecipients

    if (rawCandidateEmails.length > 0) {
      const verification = await verifyCampaignListPreflight(rawCandidateEmails)
      if (!verification.isApproved) {
        return NextResponse.json(
          {
            ok: false,
            error: verification.rejectionReason || 'List rejected by preflight verification gate.',
            details: {
              total: verification.total,
              invalidCount: verification.invalidCount,
              predictedBounceRate: verification.predictedBounceRate,
              invalidRecipients: verification.invalidRecipients.slice(0, 10),
            },
          },
          { status: 400 }
        )
      }

      // Filter out invalid addresses from explicit recipients
      if (explicitRecipients.length > 0 && verification.invalidRecipients.length > 0) {
        const invalidSet = new Set(verification.invalidRecipients.map((e) => e.toLowerCase()))
        verifiedRecipients = explicitRecipients.filter((r) => !invalidSet.has(r.email.toLowerCase()))
      }
    }

    const requestedCount = verifiedRecipients.length > 0
      ? (leadCount ? Math.min(leadCount, verifiedRecipients.length) : verifiedRecipients.length)
      : (leadCount || rawCandidateEmails.length)
    if (requestedCount === 0) return failed('There are no recipients to send to.', undefined, 400)

    // Today's allowance across the pool. Anything beyond it stays queued and
    // drips out on later days via the resume job, so a spent allowance is
    // reported, not refused. The domain gate (sending_domains) is in here too.
    const perMailboxShare = Math.ceil(requestedCount / pool.length)
    const poolChecks = await Promise.all(pool.map((m) => checkWarmupAllowed(m, perMailboxShare)))

    // Mailboxes on a domain that may not send cold mail (resting, aging,
    // unapproved, unregistered) are refused outright rather than queued.
    const domainBlocked = poolChecks.flatMap((c, i) => (c.domainBlocked ? [`${pool[i]}: ${c.reason}`] : []))
    if (domainBlocked.length > 0) {
      return NextResponse.json(
        { ok: false, error: `Some selected mailboxes can't send cold mail yet. ${domainBlocked.join(' ')}` },
        { status: 400 }
      )
    }
    // Mailboxes on one domain share its remaining cap: sum per domain, then
    // clamp to what the domain has left.
    const perDomain = new Map<string, { allowed: number; remaining: number }>()
    poolChecks.forEach((c, i) => {
      const d = pool[i].split('@')[1] || ''
      const acc = perDomain.get(d) ?? { allowed: 0, remaining: c.domainRemaining ?? Infinity }
      acc.allowed += c.allowed
      perDomain.set(d, acc)
    })
    const allowedToday = Math.min(
      requestedCount,
      [...perDomain.values()].reduce((n, d) => n + Math.min(d.allowed, d.remaining), 0)
    )
    const queuedRemainder = requestedCount - allowedToday

    // 5. Content quality & anti-deception gate (blocks deceptive OTP/callback lures, fake Re: threads, etc.)
    if (subject || bodyTemplate || body) {
      const contentQuality = scanContentQuality({
        subject: subject || `Dispatch Notification - ${domain}`,
        bodyHtml: bodyTemplate || body || '',
      })
      if (!contentQuality.isSafe) {
        const highIssues = contentQuality.issues.filter((i) => i.severity === 'high').map((i) => i.title)
        return NextResponse.json(
          {
            ok: false,
            error: `Content quality gate failed (grade ${contentQuality.grade}): ${highIssues.join('; ') || contentQuality.issues[0]?.title || 'Unsafe content'}`,
            contentQuality,
          },
          { status: 422 }
        )
      }
    }

    // 6. Postmaster reputation/spam-rate gate (< 0.3%) & DNS/PTR authentication gate
    const poolDomains = pool.map((m) => m.split('@')[1] || domain)
    const domainGateError = await verifyDomainPreflightGates(poolDomains)
    if (domainGateError) return domainGateError

    // Pre-send spam check (rspamd): refuse to launch copy that scores as spam.
    // Fails closed -- if the scorer can't be reached, nothing is launched.
    try {
      const spam = await scoreCampaignContent({
        subject: subject || `Dispatch Notification - ${domain}`,
        bodyTemplate: bodyTemplate || body || '',
        fromMailbox: pool[0],
        trackOpens: trackOpens ?? false,
        campaignId: id,
      })
      if (spam.verdict === 'block') {
        return NextResponse.json({ ok: false, error: `Spam check failed: ${spam.reason}`, spamCheck: spam }, { status: 422 })
      }
    } catch (err) {
      const reason = err instanceof SpamCheckUnavailableError ? err.message : `Spam check error: ${err instanceof Error ? err.message : String(err)}`
      return NextResponse.json({ ok: false, error: `Not launched: the pre-send spam check could not run (${reason}).` }, { status: 503 })
    }

    const audienceError = await audienceGate((explicitRecipients.length ? verifiedRecipients.map(r => r.email) : rawCandidateEmails).slice(0, requestedCount))
    if (audienceError) return audienceError
    const started = await updateCampaignStatus(id, 'running')
    if (!started.ok) return failed('Starting the campaign failed (campaign row not found or not writable)')

    // Fire-and-forget: a real blast runs for minutes-to-hours under throttling,
    // far longer than an HTTP request should stay open. The dashboard polls
    // campaigns/send_stats separately to reflect progress.
    dispatchBlastDirect({
      campaignId: id,
      domain,
      subject: subject || `Dispatch Notification - ${domain}`,
      bodyTemplate: bodyTemplate || body || '',
      // The wizard's pacing (it used to be ignored here in favour of fixed
      // 20-45s, while the resume job used the campaign's own settings).
      throttling: {
        minDelaySeconds: Number(throttling?.minDelaySeconds) || 20,
        maxDelaySeconds: Number(throttling?.maxDelaySeconds) || 45,
        maxPerHour: Number(throttling?.maxPerHour) || 180,
        trackOpens: trackOpens ?? false,
      },
      leadCount: requestedCount,
      fromMailboxes: pool,
      recipients: verifiedRecipients.length > 0 ? verifiedRecipients : undefined,
    }).catch((err) => {
      console.error('[Blast Route] Direct SMTP dispatch failed:', err)
    })

    return NextResponse.json({
      ok: true,
      campaignId: id,
      status: 'running',
      allowed: allowedToday,
      queuedRemainder,
      warning:
        queuedRemainder > 0
          ? `${allowedToday} of ${requestedCount} can send today across ${pool.length} mailbox(es); the remaining ${queuedRemainder} are queued and will send as warmup allowances refresh.`
          : undefined,
      mailboxes: pool,
      warmup: {
        remainingToday: allowedToday,
        perMailbox: pool.map((mailbox, i) => ({
          mailbox,
          cap: poolChecks[i].cap,
          rampDay: poolChecks[i].rampDay,
          sentToday: poolChecks[i].sentToday,
          allowedToday: poolChecks[i].allowed,
        })),
      },
    })
  }

  if (process.env.NODE_ENV === 'production' && (action === 'start' || action === 'resume')) {
    return NextResponse.json({ ok: false, error: 'This transport cannot enforce verified recipients.' }, { status: 422 })
  }
  try {
    let campaign: ListmonkCampaign | null = null
    const numericId = typeof campaignId === 'number' ? campaignId : parseInt(String(campaignId), 10)

    // Attempt to load existing campaign from Listmonk if numeric ID is valid
    if (!isNaN(numericId) && numericId > 0) {
      try {
        campaign = await getCampaign(numericId)
      } catch {
        // Not found by ID in Listmonk, will create below if creating
      }
    }

    // If campaign does not exist yet, create it via Listmonk client
    if (!campaign) {
      const createInput: ListmonkCreateCampaignInput = {
        name: name || `Campaign ${campaignId}`,
        subject: subject || `Dispatch Notification - ${domain}`,
        lists: lists.length > 0 ? lists : [1],
        body: body || bodyTemplate || '',
        from_email: from_email || `dispatch@${domain}`,
        template_id,
      }
      campaign = await createCampaign(createInput)
    }

    // Execute requested campaign status transition
    if (action === 'start' || action === 'resume') {
      await startCampaign(campaign.id)
      campaign.status = 'running'
    } else if (action === 'pause') {
      await pauseCampaign(campaign.id)
      campaign.status = 'paused'
    } else if (action === 'cancel') {
      await cancelCampaign(campaign.id)
      campaign.status = 'cancelled'
    }

    // Return Listmonk campaign details
    return NextResponse.json({
      ok: true,
      campaignId: campaign.id,
      status: campaign.status,
      campaign,
    })
  } catch (error) {
    console.error('[Blast Route] Listmonk proxy operation failed:', error)
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Listmonk operation failed',
        campaignId,
      },
      { status: 502 }
    )
  }
}
