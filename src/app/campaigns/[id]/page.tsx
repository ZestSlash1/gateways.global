'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ChevronLeft, Download, RotateCw, Search } from 'lucide-react'
import { useCampaignStore } from '@/lib/campaign-store'
import { fetchCampaignReplies, type EmailReply } from '@/lib/supabase'
import { SpamScorePanel } from '@/components/campaigns/SpamScorePanel'

/**
 * One campaign, from its campaigns row, its blast_queue rows and its
 * mailboxes' warmup state. This page used to be mostly invented: a Twilio
 * "hotline" (+1 415 890-3829), a top-links table derived from reply counts,
 * a 52/27/21 desktop/mobile/tablet split, "180/hr cap", "Arm: 5 bounces",
 * "99.8% Healthy", a fixed "Sarah Connor" email preview, the workspace-wide
 * chart presented as this campaign's, and a fake campaign for unknown ids.
 */

interface RecipientRow {
  id: string
  recipient_email: string
  status: string
  assigned_mailbox: string | null
  sent_at: string | null
  opened_at: string | null
  clicked_at: string | null
  error_message: string | null
  created_at: string
}

const PAGE_SIZE = 100
const fmtUtc = (iso?: string | null) => (iso ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : '—')
const pct = (n: number, d: number) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : '—')

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="dispatch-card p-4">
      <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">{label}</div>
      <div className="text-2xl font-bold tracking-tight text-slate-900 mt-1">{value}</div>
      {note && <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{note}</div>}
    </div>
  )
}

export default function CampaignDetailPage() {
  const params = useParams()
  const campaignId = params.id as string
  const { campaigns, mailboxes, loadRealData, loaded } = useCampaignStore()
  const [activeTab, setActiveTab] = useState<'overview' | 'content' | 'recipients' | 'replies' | 'mailboxes'>('overview')

  useEffect(() => {
    loadRealData()
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadRealData()
    }, 15000)
    return () => clearInterval(interval)
  }, [loadRealData])

  const campaign = campaigns.find((c) => c.id === campaignId)

  // Recipients (server-side paging/filtering; the real total comes back)
  const [rows, setRows] = useState<RecipientRow[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [rowsLoading, setRowsLoading] = useState(false)
  const [rowsError, setRowsError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const fetchPage = useCallback(
    async (from: number, limit = PAGE_SIZE) => {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(from), status: statusFilter })
      if (search.trim()) qs.set('search', search.trim())
      const res = await fetch(`/api/campaigns/${campaignId}/recipients?${qs}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `HTTP ${res.status}`)
      return body as { recipients: RecipientRow[]; total: number }
    },
    [campaignId, statusFilter, search]
  )

  const loadRecipients = useCallback(async () => {
    setRowsLoading(true)
    setRowsError(null)
    try {
      const body = await fetchPage(offset)
      setRows(body.recipients)
      setTotal(body.total)
    } catch (err) {
      setRowsError(err instanceof Error ? err.message : String(err))
    } finally {
      setRowsLoading(false)
    }
  }, [fetchPage, offset])

  useEffect(() => {
    if (activeTab === 'recipients') loadRecipients()
  }, [activeTab, loadRecipients])

  // Replies found in the sending mailboxes (reply scanner, every 15 min)
  const [replies, setReplies] = useState<EmailReply[]>([])
  const [repliesLoading, setRepliesLoading] = useState(false)
  const [repliesError, setRepliesError] = useState<string | null>(null)
  const loadReplies = useCallback(async () => {
    setRepliesLoading(true)
    setRepliesError(null)
    try {
      setReplies(await fetchCampaignReplies(campaignId))
    } catch (err) {
      setRepliesError(err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err))
    } finally {
      setRepliesLoading(false)
    }
  }, [campaignId])
  useEffect(() => {
    if (activeTab === 'replies') loadReplies()
  }, [activeTab, loadReplies])

  const exportRecipients = async () => {
    setExporting(true)
    setRowsError(null)
    try {
      const all: RecipientRow[] = []
      for (let from = 0; ; from += 500) {
        const body = await fetchPage(from, 500)
        all.push(...body.recipients)
        if (body.recipients.length < 500) break
      }
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const header = ['Email', 'Status', 'Mailbox', 'Sent at (UTC)', 'Opened at', 'Clicked at', 'Error']
      const csv = [
        header,
        ...all.map((r) => [r.recipient_email, r.status, r.assigned_mailbox, r.sent_at, r.opened_at, r.clicked_at, r.error_message]),
      ]
        .map((r) => r.map(esc).join(','))
        .join('\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `campaign-${campaignId}-recipients.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setRowsError(`Export failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setExporting(false)
    }
  }

  const pool = useMemo(() => {
    const emails = campaign?.throttling?.selectedMailboxes ?? []
    return emails.map((email) => {
      const mb = mailboxes.find((m) => m.email.toLowerCase() === email.toLowerCase())
      return {
        email,
        known: Boolean(mb),
        paused: mb?.status === 'paused',
        cap: mb?.dailyLimit ?? 0,
        sentToday: mb?.sentToday ?? 0,
        rampDay: mb?.rampDay ?? null,
      }
    })
  }, [campaign, mailboxes])

  if (!campaign) {
    return (
      <div className="space-y-4 max-w-3xl mx-auto">
        <Link href="/campaigns" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900">
          <ChevronLeft className="w-4 h-4" /> Campaigns
        </Link>
        <div className="dispatch-card p-8 text-center text-sm text-slate-600">
          {loaded ? 'This campaign does not exist (it may have been deleted).' : 'Loading campaign…'}
        </div>
      </div>
    )
  }

  const sent = campaign.sentCount || 0
  const delivered = campaign.deliveredCount || 0
  const bounced = campaign.bouncedCount || 0
  const clicked = campaign.clickedCount ?? 0
  const opened = campaign.openedCount || 0
  const replied = campaign.repliedCount || 0
  const trackOpens = Boolean(campaign.throttling?.trackOpens)
  const t = campaign.throttling
  const sendingPool = pool.filter((p) => p.known && !p.paused)
  const poolCap = sendingPool.reduce((s, p) => s + p.cap, 0)
  const poolLeft = sendingPool.reduce((s, p) => s + Math.max(0, p.cap - p.sentToday), 0)
  const domains = Array.from(new Set(pool.map((p) => p.email.split('@')[1]).filter(Boolean))).sort()
  const bounceRate = sent > 0 ? (bounced / sent) * 100 : null

  const statusLabel: Record<string, string> = { running: 'Sending', paused: 'Paused', completed: 'Completed', draft: 'Draft' }

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* Header */}
      <div className="dispatch-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/campaigns" className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-500">
            <ChevronLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-slate-900 truncate">{campaign.name}</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                {statusLabel[campaign.status] || campaign.status}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Created {fmtUtc(campaign.createdAt)} ·{' '}
              {domains.length > 0 ? `sending from ${domains.join(', ')}` : 'no sending mailboxes recorded'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            loadRealData()
            if (activeTab === 'recipients') loadRecipients()
            if (activeTab === 'replies') loadReplies()
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start sm:self-auto"
        >
          <RotateCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {(
          [
            ['overview', 'Overview'],
            ['content', 'Content'],
            ['recipients', 'Recipients'],
            ['replies', 'Replies'],
            ['mailboxes', 'Mailboxes'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
              activeTab === id ? 'bg-[#0A041A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <Stat
              label="Sent"
              value={sent.toLocaleString()}
              note={`of ${campaign.totalLeads.toLocaleString()} leads (${pct(sent, campaign.totalLeads)})`}
            />
            <Stat label="Accepted" value={delivered.toLocaleString()} note={`${pct(delivered, sent)} of sent, accepted by the receiving server (not proof of inbox)`} />
            <Stat label="Bounced / rejected" value={bounced.toLocaleString()} note={`${pct(bounced, sent)} of sent`} />
            <Stat label="Replied" value={replied.toLocaleString()} note={`people who wrote back, ${pct(replied, delivered)} of accepted (autoresponders excluded)`} />
            <Stat label="Clicked" value={clicked.toLocaleString()} note={`unique recipients, ${pct(clicked, delivered)} of accepted`} />
            <Stat
              label="Opened"
              value={trackOpens ? opened.toLocaleString() : 'Off'}
              note={trackOpens ? `unique recipients, ${pct(opened, delivered)} of accepted` : 'open tracking was not enabled for this campaign'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="dispatch-card p-4 text-xs text-slate-600 space-y-1.5">
              <div className="font-bold text-slate-900 text-sm">Pacing</div>
              <div>
                Delay between sends (per mailbox): {t?.minDelaySeconds ?? '?'}–{t?.maxDelaySeconds ?? '?'} s, at most{' '}
                {t?.maxPerHour ?? '?'} per hour per mailbox.
              </div>
              <div>
                Daily limit: the sum of the pool&apos;s warmup caps, {poolCap.toLocaleString()}/day today ({poolLeft.toLocaleString()} left,
                UTC). Unsent recipients stay queued and go out on later days.
              </div>
            </div>
            <div className="dispatch-card p-4 text-xs text-slate-600 space-y-1.5">
              <div className="font-bold text-slate-900 text-sm">Bounce guard</div>
              <div>
                Every 15 minutes a server job pauses any sending campaign whose bounces pass 2% of its sends.
              </div>
              <div>
                This campaign: {bounceRate === null ? 'nothing sent yet' : `${bounceRate.toFixed(1)}% bounced`}
                {bounceRate !== null && bounceRate > 2 && ' (above the limit)'}.
              </div>
              <div className="text-slate-400">Spam complaints are not tracked (no feedback loop is connected).</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'content' && (
        <div className="dispatch-card p-5">
          <SpamScorePanel request={{ campaignId }} />
        </div>
      )}

      {activeTab === 'content' && (
        <div className="dispatch-card p-5 space-y-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Subject (as saved)</div>
            <div className="font-mono text-sm text-slate-900 mt-1 break-words">{campaign.subject || '(empty)'}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
              Body template (as saved; {'{{merge tags}}'} and {'{spin|text}'} are filled per recipient at send time)
            </div>
            <pre className="mt-1 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap break-words max-h-[480px] overflow-auto">
              {campaign.bodyTemplate || '(empty)'}
            </pre>
          </div>
        </div>
      )}

      {activeTab === 'recipients' && (
        <div className="dispatch-card p-5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
            <div className="flex gap-2 items-center flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setOffset(0)
                  }}
                  placeholder="Search email"
                  className="pl-8 pr-3 py-1.5 rounded-full border border-slate-200 text-xs"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value)
                  setOffset(0)
                }}
                className="px-3 py-1.5 rounded-full border border-slate-200 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="sent">Sent</option>
                <option value="bounced">Bounced</option>
                <option value="failed">Rejected at send</option>
              </select>
            </div>
            <button
              type="button"
              onClick={exportRecipients}
              disabled={exporting || total === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> {exporting ? 'Exporting…' : `Export ${total.toLocaleString()} rows`}
            </button>
          </div>

          {rowsError && <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{rowsError}</div>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Mailbox</th>
                  <th className="py-2 pr-3">Sent (UTC)</th>
                  <th className="py-2 pr-3">Clicked</th>
                  <th className="py-2">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-mono">{r.recipient_email}</td>
                    <td className="py-2 pr-3">{r.status}</td>
                    <td className="py-2 pr-3">{r.assigned_mailbox || '—'}</td>
                    <td className="py-2 pr-3">{r.sent_at ? fmtUtc(r.sent_at) : '—'}</td>
                    <td className="py-2 pr-3">{r.clicked_at ? fmtUtc(r.clicked_at) : '—'}</td>
                    <td className="py-2 text-slate-500 truncate max-w-[260px]" title={r.error_message || ''}>
                      {r.error_message || '—'}
                    </td>
                  </tr>
                ))}
                {!rowsLoading && rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      {rowsError ? 'Could not load recipients.' : 'No recipients match.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {total === 0 ? '0 rows' : `${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${total.toLocaleString()}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={offset === 0 || rowsLoading}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total || rowsLoading}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'replies' && (
        <div className="dispatch-card p-5 space-y-3">
          <p className="text-xs text-slate-500">
            Mail from this campaign&apos;s recipients, found in the sending mailboxes every 15 minutes. Messages stay unread in
            the mailbox; open it in mailcow webmail to answer. &quot;Opt-out&quot; replies were added to the suppression list
            automatically.
          </p>
          {repliesError && <p className="text-xs text-danger-strong">Could not load replies: {repliesError}</p>}
          {repliesLoading && replies.length === 0 && <p className="text-xs text-slate-500">Loading…</p>}
          {!repliesLoading && !repliesError && replies.length === 0 && <p className="text-xs text-slate-500">No replies yet.</p>}
          {replies.map((r) => (
            <div key={r.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-800">{r.from_email}</span>
                <span className="flex items-center gap-2 text-slate-500">
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      r.kind === 'human'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.kind === 'unsubscribe'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {r.kind === 'human' ? 'Reply' : r.kind === 'unsubscribe' ? 'Opt-out' : 'Auto-reply'}
                  </span>
                  {fmtUtc(r.received_at)}
                </span>
              </div>
              <div className="font-semibold text-slate-900">{r.subject || '(no subject)'}</div>
              {r.snippet && <div className="text-slate-600 whitespace-pre-line">{r.snippet}</div>}
              <div className="text-slate-400">to {r.mailbox}</div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'mailboxes' && (
        <div className="dispatch-card p-5 space-y-2">
          <p className="text-xs text-slate-500">
            The campaign sends round-robin from these mailboxes, each up to its own warmup cap per UTC day.
          </p>
          {pool.length === 0 && <p className="text-xs text-slate-500">No mailboxes recorded for this campaign.</p>}
          {pool.map((p) => (
            <div key={p.email} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs">
              <span className="font-mono text-slate-800">{p.email}</span>
              <span className="text-slate-600">
                {!p.known
                  ? 'not found in mailboxes'
                  : p.paused
                    ? 'paused (not sending)'
                    : `${p.sentToday.toLocaleString()} / ${p.cap.toLocaleString()} today${p.rampDay ? ` · warmup day ${p.rampDay}` : ''}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
