import { allRows, rowsIn } from '@/lib/postgrest'
import 'server-only'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAdminClient } from '@/lib/server/auth'
import { domainSendGate, type SendingDomainRecord } from '@/lib/domain-ramp'
import { isMicrosoftConsumerAddress, skipMicrosoftConsumer } from '@/lib/send-policy'
import { dispatchBlastDirect } from '@/lib/server/blast-worker'
import { verifyCampaignListPreflight } from '@/lib/server/list-preflight-verifier'
import { scoreCampaignContent, SpamCheckUnavailableError } from '@/lib/server/spam-score'
import { listFleetAgents, type FleetAgentWithMailbox } from './fleet-service'
import { interleaveLeads } from './fleet-balancer'
import { assignUploadedLeadsToMission, type RawUploadedLead } from './fleet-mission-service'
import { findAllocatedEmails, normalizeEmail } from './lead-allocation'
import {
  distributionWeight,
  splitByWeight,
  dealByShares,
  estimateDays,
  type DotCapacity,
  type PlannedDot,
  type ExcludedDot,
  type DistributionPlan,
} from './fleet-split'
import { formatEmailBodyHtml } from '@/lib/mission-template-converter'


/**
 * Splits one master lead list across the Dots that can actually send, and
 * launches each Dot's share as a regular campaign (one per Dot, from that
 * Dot's mailbox) so it goes through the same pipeline as every other send:
 * blast_queue, warmup caps, send window, suppression and mailbox checks per
 * send, bounce-guard, and the resume job that drips the backlog out over days.
 */

// `leads.domain` / `campaigns.domain` is the workspace, not a sending domain.
const WORKSPACE_DOMAIN = 'gateways.global'
const DEFAULT_THROTTLING = { minDelaySeconds: 20, maxDelaySeconds: 45, maxPerHour: 180 }

export type { DotCapacity, PlannedDot, ExcludedDot, DistributionPlan }

interface WarmupRow {
  mailbox: string
  daily_cap: number | null
  target_cap: number | null
  ramp_day: number | null
  sent_today: number | null
  last_sent_date: string | null
  consecutive_clean_days: number | null
  sent_yesterday: number | null
  bounces_yesterday: number | null
  complaints_yesterday: number | null
}

interface EligibleDot {
  agent: FleetAgentWithMailbox
  capacity: DotCapacity
}

/**
 * Which active Dots can send cold mail now, and how much. Read-only on
 * purpose: warmup-guard's checkWarmupAllowed() creates a Day-1 warmup row for
 * any mailbox without one, so calling it just to preview a plan would enrol
 * every idle Dot in warmup. The same gates are applied for real at send time.
 */
async function loadEligibleDots(
  supabase: SupabaseClient
): Promise<{ eligible: EligibleDot[]; excluded: ExcludedDot[] }> {
  const agents = (await listFleetAgents()).filter((a) => a.isActive)
  const emails = agents.map((a) => a.email.toLowerCase())
  const today = new Date().toISOString().slice(0, 10)

  const [mailboxesRes, warmupRes, domainsRes] = await Promise.all([
    rowsIn(emails, batch => supabase.from('mailboxes').select('email, status').in('email', batch)),
    allRows(supabase
      .from('mailbox_warmup')
      .select('mailbox, daily_cap, target_cap, ramp_day, sent_today, last_sent_date, consecutive_clean_days, sent_yesterday, bounces_yesterday, complaints_yesterday'), 'mailbox'),
    allRows(supabase.from('sending_domains').select('*'), 'domain'),
  ])
  for (const res of [mailboxesRes, warmupRes, domainsRes]) {
    if (res.error) throw new Error(`Failed to read sending capacity: ${res.error.message}`)
  }

  const mailboxStatus = new Map((mailboxesRes.data ?? []).map((m: { email: string; status: string }) => [m.email.toLowerCase(), m.status]))
  const warmup = new Map((warmupRes.data as WarmupRow[]).map((w) => [w.mailbox.toLowerCase(), w]))
  const domains = new Map((domainsRes.data as SendingDomainRecord[]).map((d) => [d.domain.toLowerCase(), d]))
  const sentTodayOf = (w: WarmupRow) => (!w.last_sent_date || w.last_sent_date === today ? w.sent_today ?? 0 : 0)

  // Auto-enroll or treat active mailboxes on approved domains without a warmup row as Day 1 warmup
  const uninitialized = agents.filter((a) => {
    const email = a.email.toLowerCase()
    const domainName = email.split('@')[1] ?? ''
    const domain = domains.get(domainName)
    const status = mailboxStatus.get(email)
    return status !== undefined && status !== 'paused' && domain && domainSendGate(domain).ok && !warmup.has(email)
  })

  if (uninitialized.length > 0) {
    const toInsert = uninitialized.map((a) => ({
      mailbox: a.email.toLowerCase(),
      started_at: new Date().toISOString(),
      ramp_day: 1,
      daily_cap: 5,
      target_cap: 30,
      sent_today: 0,
      bounces_today: 0,
      complaints_today: 0,
      bounces_yesterday: 0,
      complaints_yesterday: 0,
      sent_yesterday: 0,
      consecutive_clean_days: 0,
      last_sent_date: today,
      updated_at: new Date().toISOString(),
    }))

    try {
      await supabase.from('mailbox_warmup').upsert(toInsert, { onConflict: 'mailbox' })
    } catch (err) {
      console.warn('[fleet-distribution] Failed to auto-enroll mailboxes in mailbox_warmup:', err)
    }

    for (const row of toInsert) {
      warmup.set(row.mailbox, row)
    }
  }

  // A domain's daily cap is shared by every mailbox on it, idle ones included.
  const domainSentToday = new Map<string, number>()
  for (const w of warmup.values()) {
    const d = w.mailbox.split('@')[1]?.toLowerCase() ?? ''
    domainSentToday.set(d, (domainSentToday.get(d) ?? 0) + sentTodayOf(w))
  }

  const excluded: ExcludedDot[] = []
  const candidates: { agent: FleetAgentWithMailbox; w: WarmupRow; domain: SendingDomainRecord }[] = []
  for (const agent of agents) {
    const email = agent.email.toLowerCase()
    const domainName = email.split('@')[1] ?? ''
    const out = (reason: string) => excluded.push({ dotId: agent.dotId, displayName: agent.displayName, email, reason })
    const domain = domains.get(domainName)
    let w = warmup.get(email)

    if (mailboxStatus.get(email) === undefined) out('No mailbox is linked to this Dot.')
    else if (mailboxStatus.get(email) === 'paused') out('Its mailbox is paused.')
    else if (!domain) out(`${domainName} is not a registered sending domain.`)
    else if (!domainSendGate(domain).ok) out((domainSendGate(domain) as { reason: string }).reason)
    else {
      if (!w) {
        // Fallback: treat as Day 1 warmup instead of permanently excluding
        w = {
          mailbox: email,
          daily_cap: 5,
          target_cap: 30,
          ramp_day: 1,
          sent_today: 0,
          last_sent_date: today,
          consecutive_clean_days: 0,
          sent_yesterday: 0,
          bounces_yesterday: 0,
          complaints_yesterday: 0,
        }
      }
      candidates.push({ agent, w, domain })
    }
  }

  // Scale each mailbox's cap down when the domain's cap is smaller than the sum of its mailboxes' caps.
  const capSumByDomain = new Map<string, number>()
  for (const { w, domain } of candidates) {
    capSumByDomain.set(domain.domain, (capSumByDomain.get(domain.domain) ?? 0) + (w.daily_cap ?? 0))
  }

  const eligible = candidates.map(({ agent, w, domain }) => {
    const cap = w.daily_cap ?? 0
    const sentToday = sentTodayOf(w)
    const capSum = capSumByDomain.get(domain.domain) || 1
    const domainFactor = Math.min(1, domain.daily_cap / capSum)
    const domainLeft = Math.max(0, domain.daily_cap - (domainSentToday.get(domain.domain.toLowerCase()) ?? 0))
    const sentYesterday = w.sent_yesterday ?? 0
    const capacity: DotCapacity = {
      cap,
      dailyCapacity: Math.floor(cap * domainFactor),
      remainingToday: Math.min(Math.max(0, cap - sentToday), Math.floor((domainLeft * cap) / capSum)),
      targetCap: w.target_cap ?? cap,
      rampDay: w.ramp_day ?? 1,
      consecutiveCleanDays: w.consecutive_clean_days ?? 0,
      bounceRateYesterday: sentYesterday > 0 ? (w.bounces_yesterday ?? 0) / sentYesterday : 0,
      complaintRateYesterday: sentYesterday > 0 ? (w.complaints_yesterday ?? 0) / sentYesterday : 0,
    }
    return { agent, capacity }
  })

  return { eligible, excluded }
}

function buildPlan(leadCount: number, eligible: EligibleDot[], excluded: ExcludedDot[], dotIds?: string[]): DistributionPlan {
  const wanted = dotIds && dotIds.length > 0 ? new Set(dotIds) : null
  const selected = eligible.map((e) => !wanted || wanted.has(e.agent.dotId))
  const weights = eligible.map((e, i) => (selected[i] ? distributionWeight(e.capacity) : 0))
  const shares = splitByWeight(leadCount, weights)

  const dots: PlannedDot[] = eligible.map((e, i) => ({
    dotId: e.agent.dotId,
    displayName: e.agent.displayName,
    email: e.agent.email.toLowerCase(),
    capacity: e.capacity,
    selected: selected[i],
    weight: weights[i],
    share: shares[i],
    estimatedDays: estimateDays(shares[i], e.capacity),
  }))
  const used = dots.filter((d) => d.selected && d.share > 0)
  return {
    leadCount: shares.reduce((a, b) => a + b, 0),
    dots,
    excluded,
    dailyCapacity: used.reduce((n, d) => n + d.capacity.dailyCapacity, 0),
    estimatedDays: used.reduce((n, d) => Math.max(n, d.estimatedDays), 0),
  }
}

/** Preview: which Dots get how many of `leadCount` leads. No side effects. */
export async function planDistribution(leadCount: number, dotIds?: string[]): Promise<DistributionPlan> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) throw new Error('Supabase admin client unavailable')
  const { eligible, excluded } = await loadEligibleDots(supabase)
  return buildPlan(Math.max(0, Math.floor(leadCount)), eligible, excluded, dotIds)
}

export interface DistributionContent {
  /** 'shared': one message for every Dot. 'own': each Dot's latest mission message, falling back to the shared one. */
  mode: 'shared' | 'own'
  subject: string
  bodyHtml: string
  aiFallbackText?: string
}

export interface LaunchDistributionInput {
  title: string
  leads: RawUploadedLead[]
  dotIds?: string[]
  content: DistributionContent
}

export interface LaunchedDot {
  dotId: string
  displayName: string
  email: string
  missionId?: string
  campaignId?: string
  assigned: number
  ownContent: boolean
  error?: string
}

export interface LaunchDistributionResult {
  launched: LaunchedDot[]
  /** Already with another Dot (another launch got there first). */
  skippedAllocated: number
  /** Outlook/Hotmail/Live addresses this server's mail can't reach. */
  skippedMicrosoft: number
  /** Failed the list sample check. */
  skippedInvalid: number
  preflight: { sampled: number; predictedBounceRate: number }
}

export class DistributionRefusedError extends Error {}

/**
 * Prepares an email message body for fleet distribution.
 * If user entered plain text without HTML, formats it into responsive email HTML with signature.
 * If user entered HTML without a signature placeholder, seamlessly appends the signature block.
 */
export function prepareDistributionBody(body: string): string {
  const trimmed = (body || '').trim()
  if (!trimmed) return ''

  // If plain text (no HTML tags), format into responsive HTML email with signature
  if (!/<[a-z][\s\S]*>/i.test(trimmed)) {
    return formatEmailBodyHtml(trimmed)
  }

  // If HTML, ensure it has {{signature}} or {{sender_signature}} or {{sender_name}}
  if (!/\{\{\s*(signature|sender_signature|sender_name)\s*\}\}/i.test(trimmed)) {
    if (/<\/body>/i.test(trimmed)) {
      return trimmed.replace(
        /<\/body>/i,
        `\n  <div style="margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px;">\n    {{signature}}\n  </div>\n</body>`
      )
    }
    return `${trimmed}\n\n<div style="margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px;">\n  {{signature}}\n</div>`
  }

  return trimmed
}

export function personaFields(agent: FleetAgentWithMailbox, aiFallbackText: string): Record<string, string> {
  // Same fallback signature as fleet-ai-infill's renderMissionHtml (test sends).
  const signature =
    agent.signatureHtml ||
    `<br>Best regards,<br><b>${agent.displayName}</b>${agent.title ? `<br><i>${agent.title}</i>` : ''}`
  return {
    sender_name: agent.displayName,
    sender_first_name: agent.displayName.split(/\s+/)[0] || agent.displayName,
    sender_title: agent.title || '',
    sender_email: agent.email,
    sender_signature: signature,
    signature,
    // No AI generator is wired into the send path; {{ai_intro}} gets the operator's fallback line.
    ai_intro: aiFallbackText,
    ai_hook: aiFallbackText,
  }
}

async function latestMissionContent(
  supabase: SupabaseClient,
  dotIds: string[]
): Promise<Map<string, { subject: string; bodyHtml: string; aiFallbackText?: string }>> {
  const { data, error } = await rowsIn(dotIds, batch => supabase
    .from('fleet_missions')
    .select('dot_id, subject, body_html, ai_fallback_text, created_at')
    .in('dot_id', batch)
    .order('created_at', { ascending: false }))
  if (error) throw new Error(`Failed to read Dot messages: ${error.message}`)
  const latest = new Map<string, { subject: string; bodyHtml: string; aiFallbackText?: string }>()
  for (const row of data ?? []) {
    if (latest.has(row.dot_id) || !row.subject?.trim() || !row.body_html?.trim()) continue
    latest.set(row.dot_id, { subject: row.subject, bodyHtml: row.body_html, aiFallbackText: row.ai_fallback_text || undefined })
  }
  return latest
}

/**
 * Launches the master list. Refuses the whole launch (nothing created, nothing
 * sent) when the list sample or any message fails its check, like the
 * campaign blast route does for a single campaign.
 */
export async function launchDistribution(input: LaunchDistributionInput): Promise<LaunchDistributionResult> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) throw new Error('Supabase admin client unavailable')
  const rawBodyHtml = input.content.bodyHtml?.trim() ?? ''
  const preparedSharedBody = prepareDistributionBody(rawBodyHtml)
  const shared = {
    subject: input.content.subject?.trim() ?? '',
    bodyHtml: preparedSharedBody,
    aiFallbackText: input.content.aiFallbackText?.trim() || 'I came across your profile and wanted to connect directly.',
  }
  if (!shared.subject || !shared.bodyHtml) throw new DistributionRefusedError('A subject and message body are required.')

  // 1. One row per address; drop what another Dot has and what can't be delivered from here.
  const byEmail = new Map<string, RawUploadedLead>()
  for (const lead of input.leads || []) {
    const email = normalizeEmail(lead?.email)
    if (email.includes('@') && !byEmail.has(email)) byEmail.set(email, { ...lead, email })
  }
  const allocated = await findAllocatedEmails(supabase, Array.from(byEmail.keys()))
  let leads = Array.from(byEmail.values()).filter((l) => !allocated.has(l.email))
  const skippedAllocated = byEmail.size - leads.length
  const skipMicrosoft = skipMicrosoftConsumer()
  const beforeMicrosoft = leads.length
  if (skipMicrosoft) leads = leads.filter((l) => !isMicrosoftConsumerAddress(l.email))
  const skippedMicrosoft = beforeMicrosoft - leads.length
  if (leads.length === 0) throw new DistributionRefusedError('No unassigned leads are left to distribute in this list.')

  // 2. Plan against fresh capacity.
  const { eligible, excluded } = await loadEligibleDots(supabase)
  const plan = buildPlan(leads.length, eligible, excluded, input.dotIds)
  const targets = plan.dots.filter((d) => d.selected && d.share > 0)
  if (targets.length === 0) throw new DistributionRefusedError('None of the selected Dots can send cold mail right now.')

  // 3. Message per Dot, then the spam check once per distinct message (fails closed).
  const own = input.content.mode === 'own' ? await latestMissionContent(supabase, targets.map((d) => d.dotId)) : new Map()
  const contentFor = (dotId: string) => {
    const custom = own.get(dotId)
    if (custom) {
      return {
        subject: custom.subject,
        bodyHtml: prepareDistributionBody(custom.bodyHtml),
        aiFallbackText: custom.aiFallbackText ?? shared.aiFallbackText,
      }
    }
    return shared
  }
  const checked = new Set<string>()
  for (const dot of targets) {
    const c = contentFor(dot.dotId)
    const key = `${c.subject}\u0000${c.bodyHtml}`
    if (checked.has(key)) continue
    checked.add(key)
    try {
      const spam = await scoreCampaignContent({ subject: c.subject, bodyTemplate: c.bodyHtml, fromMailbox: dot.email })
      if (spam.verdict === 'block') {
        throw new DistributionRefusedError(`Spam check failed for ${own.has(dot.dotId) ? `${dot.displayName}'s message` : 'the message'}: ${spam.reason}`)
      }
    } catch (err) {
      if (err instanceof DistributionRefusedError) throw err
      const reason = err instanceof SpamCheckUnavailableError ? err.message : err instanceof Error ? err.message : String(err)
      throw new DistributionRefusedError(`Not launched: the pre-send spam check could not run (${reason}).`)
    }
  }

  // 4. List sample check (Google's 2% bounce ceiling), once for the whole list.
  const verification = await verifyCampaignListPreflight(leads.map((l) => l.email))
  if (!verification.isApproved) {
    throw new DistributionRefusedError(verification.rejectionReason || 'The list failed the bounce-rate check.')
  }
  const invalid = new Set(verification.invalidRecipients.map((e) => e.toLowerCase()))
  const beforeInvalid = leads.length
  leads = leads.filter((l) => !invalid.has(l.email))
  const skippedInvalid = beforeInvalid - leads.length

  // 5. Deal the list out by each Dot's share, with the same mail-provider mix per Dot.
  const shares = splitByWeight(leads.length, targets.map((d) => d.weight))
  const classified = interleaveLeads(leads.map((l) => ({ ...l, id: l.email })), leads.length)
  const buckets = dealByShares(classified, shares, (b) => b.espProvider).map((bucket) => bucket.map((b) => b.lead))
  const agentById = new Map(eligible.map((e) => [e.agent.dotId, e.agent]))

  // 6. One mission + one campaign per Dot.
  const launched: LaunchedDot[] = []
  for (let i = 0; i < targets.length; i++) {
    const dot = targets[i]
    const agent = agentById.get(dot.dotId)!
    const content = contentFor(dot.dotId)
    const result: LaunchedDot = {
      dotId: dot.dotId,
      displayName: dot.displayName,
      email: dot.email,
      assigned: 0,
      ownContent: own.has(dot.dotId),
    }
    launched.push(result)
    if (buckets[i].length === 0) continue

    let missionId: string | undefined
    let campaignId: string | undefined
    try {
      const { data: mission, error: missionErr } = await supabase
        .from('fleet_missions')
        .insert({
          dot_id: dot.dotId,
          title: input.title,
          subject: content.subject,
          body_html: content.bodyHtml,
          ai_fallback_text: content.aiFallbackText ?? shared.aiFallbackText,
          target_lead_count: buckets[i].length,
          status: 'running',
        })
        .select('id')
        .single()
      if (missionErr || !mission) throw new Error(missionErr?.message || 'mission insert returned nothing')
      missionId = mission.id as string

      const assignment = await assignUploadedLeadsToMission(missionId, buckets[i])
      if (assignment.assignedCount === 0) throw new Error('every lead in its share was taken by another launch')
      const assigned = new Set(assignment.assignedEmails)
      const recipients = buckets[i]
        .filter((l) => assigned.has(l.email))
        .map((l) => ({
          email: l.email,
          firstName: l.firstName,
          lastName: l.lastName,
          company: l.company,
          customFields: {
            ...(l.jobTitle ? { jobTitle: l.jobTitle } : {}),
            ...personaFields(agent, content.aiFallbackText ?? shared.aiFallbackText),
          },
        }))

      campaignId = randomUUID()
      const campaignDomain = dot.email.split('@')[1] || WORKSPACE_DOMAIN
      const throttling = { ...DEFAULT_THROTTLING, selectedMailboxes: [dot.email], trackOpens: false }
      const now = new Date().toISOString()
      const { error: campaignErr } = await supabase.from('campaigns').insert({
        id: campaignId,
        domain: campaignDomain,
        name: `${dot.displayName} · ${input.title}`,
        subject: content.subject,
        body_template: content.bodyHtml,
        status: 'running',
        total_leads: recipients.length,
        sent_count: 0,
        throttling,
        created_at: now,
        updated_at: now,
      })
      if (campaignErr) throw new Error(`campaign insert failed: ${campaignErr.message}`)

      const { error: linkErr } = await supabase
        .from('fleet_missions')
        .update({ campaign_id: campaignId, target_lead_count: recipients.length })
        .eq('id', missionId)
      if (linkErr) throw new Error(`linking the campaign failed: ${linkErr.message}`)

      // Detached like the blast route: a drain runs for hours under warmup
      // caps; the resume-blasts job picks it back up after any restart.
      dispatchBlastDirect({
        campaignId,
        domain: campaignDomain,
        subject: content.subject,
        bodyTemplate: content.bodyHtml,
        throttling,
        leadCount: recipients.length,
        fromMailboxes: [dot.email],
        recipients,
      }).catch((err) => console.error(`[fleet-distribution] Dispatch failed for ${dot.email}:`, err))

      Object.assign(result, { missionId, campaignId, assigned: recipients.length })
    } catch (err) {
      result.error = err instanceof Error ? err.message : String(err)
      // Nothing was queued for this Dot; release its leads for the next launch.
      if (campaignId) await supabase.from('campaigns').delete().eq('id', campaignId)
      if (missionId) await supabase.from('fleet_missions').delete().eq('id', missionId)
    }
  }

  return {
    launched,
    skippedAllocated,
    skippedMicrosoft,
    skippedInvalid,
    preflight: { sampled: verification.sampled ?? verification.total, predictedBounceRate: verification.predictedBounceRate },
  }
}

/**
 * Turns a Dot mission that already has its leads assigned (fleet_mission_leads)
 * into a real send: one campaign for the Dot, queued and dispatched through the
 * same pipeline as every other campaign (blast_queue, warmup caps, send window,
 * per-recipient suppression and mailbox checks, bounce-guard, resume-on-restart).
 *
 * Both single-Dot "Launch Mission" and fleet "Hit Go" used to stop after
 * inserting the mission and its leads, so they looked launched, took the leads
 * out of the pool, and never sent a thing. This is the missing send step.
 *
 * Safe to call once per mission: it links the campaign id back to the mission
 * and refuses to create a second campaign for a mission that already has one.
 */
export async function dispatchMissionCampaign(
  missionId: string
): Promise<{ ok: true; campaignId: string; recipients: number } | { ok: false; error: string }> {
  const supabase = getSupabaseAdminClient()
  if (!supabase) return { ok: false, error: 'Supabase admin client unavailable' }

  const { data: mission, error: missionErr } = await supabase
    .from('fleet_missions')
    .select('id, dot_id, title, subject, body_html, ai_fallback_text, campaign_id')
    .eq('id', missionId)
    .maybeSingle()
  if (missionErr || !mission) return { ok: false, error: missionErr?.message || 'Mission not found' }
  if (mission.campaign_id) return { ok: true, campaignId: mission.campaign_id, recipients: 0 }
  if (!mission.subject?.trim() || !mission.body_html?.trim()) return { ok: false, error: 'Mission has no subject or body.' }

  const agent = (await listFleetAgents()).find((a) => a.dotId === mission.dot_id)
  if (!agent) return { ok: false, error: 'No Dot is linked to this mission.' }

  // The leads this mission was given, with names for merge fields.
  const { data: missionLeads, error: leadsErr } = await allRows(
    supabase.from('fleet_mission_leads').select('lead_email').eq('mission_id', missionId).eq('status', 'pending'),
    'lead_email'
  )
  if (leadsErr) return { ok: false, error: leadsErr.message }
  const emails = (missionLeads || []).map((r) => normalizeEmail(r.lead_email)).filter(Boolean)
  if (emails.length === 0) return { ok: false, error: 'This mission has no leads to send to.' }

  const names = new Map<string, { first_name?: string; last_name?: string; company?: string }>()
  for (const batch of (await import('@/lib/postgrest')).inChunks(emails)) {
    const { data, error } = await allRows(
      supabase.from('leads').select('email, first_name, last_name, company').in('email', batch)
    )
    if (error) return { ok: false, error: error.message }
    for (const row of data || []) names.set(normalizeEmail(row.email), row)
  }

  const subject = mission.subject.trim()
  const bodyHtml = prepareDistributionBody(mission.body_html)
  const aiFallbackText = mission.ai_fallback_text?.trim() || 'I came across your profile and wanted to connect directly.'

  // Same content safety gate as the campaign blast route and launchDistribution
  // (fails closed: no spam scorer, no send).
  try {
    const spam = await scoreCampaignContent({ subject, bodyTemplate: bodyHtml, fromMailbox: agent.email })
    if (spam.verdict === 'block') return { ok: false, error: `Spam check failed: ${spam.reason}` }
  } catch (err) {
    const reason = err instanceof SpamCheckUnavailableError ? err.message : err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Not launched: the pre-send spam check could not run (${reason}).` }
  }

  const recipients = emails.map((email) => {
    const n = names.get(email)
    return {
      email,
      firstName: n?.first_name || '',
      lastName: n?.last_name || '',
      company: n?.company || '',
      customFields: personaFields(agent, aiFallbackText),
    }
  })

  const campaignId = randomUUID()
  const campaignDomain = agent.email.split('@')[1] || WORKSPACE_DOMAIN
  const throttling = { ...DEFAULT_THROTTLING, selectedMailboxes: [agent.email], trackOpens: false }
  const now = new Date().toISOString()
  const { error: campaignErr } = await supabase.from('campaigns').insert({
    id: campaignId,
    domain: campaignDomain,
    name: `${agent.displayName} · ${mission.title}`,
    subject,
    body_template: bodyHtml,
    status: 'running',
    total_leads: recipients.length,
    sent_count: 0,
    throttling,
    created_at: now,
    updated_at: now,
  })
  if (campaignErr) return { ok: false, error: `campaign insert failed: ${campaignErr.message}` }

  const { error: linkErr } = await supabase
    .from('fleet_missions')
    .update({ campaign_id: campaignId, target_lead_count: recipients.length })
    .eq('id', missionId)
  if (linkErr) {
    await supabase.from('campaigns').delete().eq('id', campaignId)
    return { ok: false, error: `linking the campaign failed: ${linkErr.message}` }
  }

  // Detached: a drain runs for hours under warmup caps; the resume-blasts job
  // picks it back up after any restart.
  dispatchBlastDirect({
    campaignId,
    domain: campaignDomain,
    subject,
    bodyTemplate: bodyHtml,
    throttling,
    leadCount: recipients.length,
    fromMailboxes: [agent.email],
    recipients,
  }).catch((err) => console.error(`[fleet-distribution] Mission dispatch failed for ${agent.email}:`, err))

  return { ok: true, campaignId, recipients: recipients.length }
}
