'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useModalA11y } from '@/components/ui/modal-trap'
import type { DnsCheck, SendingDomainReport, SendingDomainsOverview } from '@/lib/server/sending-domains'
import { orderedSteps, summarizeRegistry, OPTIONAL_STEPS, type RegistryTone } from '@/lib/onboarding-steps'
import {
  Globe,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  Plus,
  ChevronDown,
  ChevronUp,
  KeyRound,
  FileText,
  Mail,
  Link2,
  HelpCircle,
  Moon,
  Send,
  Inbox,
  Circle,
  MinusCircle,
  BadgeCheck,
} from 'lucide-react'

type Overview = Omit<SendingDomainsOverview, 'domains'> & { domains: SendingDomainReport[] }

const STATUS_STYLES: Record<DnsCheck['status'], string> = {
  valid: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border border-amber-200',
  invalid: 'bg-rose-50 text-rose-700 border border-rose-200',
}

const STATUS_LABEL: Record<DnsCheck['status'], string> = { valid: 'Valid', warning: 'Check', invalid: 'Fix' }

function StatusIcon({ status, className = 'w-3 h-3' }: { status: DnsCheck['status']; className?: string }) {
  if (status === 'valid') return <CheckCircle2 className={`${className} text-emerald-600`} />
  if (status === 'warning') return <AlertTriangle className={`${className} text-amber-600`} />
  return <XCircle className={`${className} text-rose-600`} />
}

function RecordIcon({ type }: { type: DnsCheck['type'] }) {
  switch (type) {
    case 'SPF':
      return <ShieldCheck className="w-3.5 h-3.5 text-[#3382F9]" />
    case 'DKIM':
      return <KeyRound className="w-3.5 h-3.5 text-warning" />
    case 'DMARC':
      return <FileText className="w-3.5 h-3.5 text-success" />
    case 'MX':
      return <Mail className="w-3.5 h-3.5 text-indigo-500" />
    case 'LINKS':
      return <Link2 className="w-3.5 h-3.5 text-purple-500" />
  }
}

function stateBadge(d: SendingDomainReport) {
  if (d.state === 'active') {
    const sending = d.mailboxes.filter((m) => m.status !== 'paused').length
    return {
      label: `Sending · ${sending} mailbox${sending === 1 ? '' : 'es'}`,
      className: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      Icon: Send,
    }
  }
  if (d.state === 'resting') {
    return {
      label: `Resting · ${d.mailboxes.length} paused`,
      className: 'bg-slate-100 text-slate-600 border border-slate-200',
      Icon: Moon,
    }
  }
  return { label: 'No mailboxes yet', className: 'bg-blue-50 text-blue-700 border border-blue-200', Icon: Inbox }
}

const TONE_STYLES: Record<RegistryTone, string> = {
  good: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  info: 'bg-blue-50 text-blue-700 border border-blue-200',
  warn: 'bg-amber-50 text-amber-700 border border-amber-200',
  bad: 'bg-rose-50 text-rose-700 border border-rose-200',
  muted: 'bg-slate-100 text-slate-600 border border-slate-200',
}

/** Card badge: the registry's view (setup, aging, ramping...) when the domain is registered, else mailbox-based. */
function cardBadge(d: SendingDomainReport) {
  if (!d.registry) return stateBadge(d)
  const r = summarizeRegistry(d.registry)
  const Icon = d.registry.state === 'resting' || d.registry.state === 'burned' ? Moon : d.registry.state === 'onboarding' ? RefreshCw : Send
  return { label: r.label, className: TONE_STYLES[r.tone], Icon }
}

function StepIcon({ status, stuck }: { status: string; stuck: boolean }) {
  if (status === 'done') return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
  if (status === 'skipped') return <MinusCircle className="w-4 h-4 text-slate-400 shrink-0" />
  if (status === 'running') return <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
  if (status === 'failed') return stuck ? <XCircle className="w-4 h-4 text-rose-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
  return <Circle className="w-4 h-4 text-slate-300 shrink-0" />
}

function dnsBadge(d: SendingDomainReport) {
  const issues = d.checks.filter((c) => c.status !== 'valid').length
  if (d.dnsStatus === 'verified') return { label: 'DNS verified', status: 'valid' as const }
  return { label: `${issues} DNS ${issues === 1 ? 'issue' : 'issues'}`, status: d.dnsStatus === 'failed' ? ('invalid' as const) : ('warning' as const) }
}

function blocklistSummary(d: SendingDomainReport): { text: string; status: DnsCheck['status'] } {
  const listed = d.blocklists.listings.filter((l) => l.status === 'listed')
  if (listed.length > 0) return { text: `Listed: ${listed.map((l) => l.list).join(', ')}`, status: 'invalid' }
  if (d.blocklists.incomplete) return { text: 'Some lookups failed', status: 'warning' }
  return { text: 'Not listed', status: 'valid' }
}

const DMARC_STATUS = { healthy: 'valid', watch: 'warning', action: 'invalid' } as const

/** One line for the domain card, plus hover detail on mail from other sources. */
function dmarcSummary(d: SendingDomainReport): { text: string; status: DnsCheck['status'] | null; detail: string } | null {
  const r = d.dmarcReports
  if (!r) return null
  if (r.health === 'no_data') return { text: 'No reports yet', status: null, detail: `Nothing from receivers in the last ${r.windowDays} days.` }
  const passPercent = r.ours.messages > 0 ? Math.round(((r.ours.messages - r.ours.failed) / r.ours.messages) * 100) : null
  const otherMessages = r.others.reduce((sum, s) => sum + s.messages, 0)
  const text =
    (passPercent === null ? 'none from this server' : `${passPercent}% pass · ${r.ours.messages} msgs`) +
    (otherMessages > 0 ? ` · ${otherMessages} from elsewhere` : '')
  const detail =
    `Last ${r.windowDays} days, ${r.reports} report(s) from ${r.reporters.join(', ')}.` +
    (r.others.length > 0
      ? `\nOther sources using this domain:\n` + r.others.slice(0, 8).map((s) => `${s.sourceIp}: ${s.messages} msgs, ${s.failed} failed`).join('\n')
      : '')
  return { text, status: DMARC_STATUS[r.health], detail }
}

function formatTime(iso?: string) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function SetupSection({
  domain,
  registry,
  approving,
  approveError,
  onApprove,
}: {
  domain: string
  registry: NonNullable<SendingDomainReport['registry']>
  approving: boolean
  approveError: string | null
  onApprove: (domain: string) => void
}) {
  const summary = summarizeRegistry(registry)
  const steps = orderedSteps(registry.steps)
  const hasChecklist = registry.steps.length > 0
  return (
    <section aria-labelledby="setup-heading" className="space-y-3 pb-4 border-b border-slate-100">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h4 id="setup-heading" className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-2">
            <span>Setup and sending</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${TONE_STYLES[summary.tone]}`}>
              {summary.label}
            </span>
          </h4>
          <p className="text-xs text-slate-600">{summary.detail}</p>
          {registry.approvedAt && (
            <p className="text-[11px] text-slate-400">
              Approved{registry.approvedBy ? ` by ${registry.approvedBy}` : ''} on{' '}
              {new Date(registry.approvedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
            </p>
          )}
        </div>
        {summary.canApprove && (
          <button
            type="button"
            onClick={() => onApprove(domain)}
            disabled={approving}
            className="shrink-0 px-3.5 py-1.5 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
          >
            {approving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <BadgeCheck className="w-3.5 h-3.5" />}
            <span>{approving ? 'Approving…' : 'Approve for sending'}</span>
          </button>
        )}
      </div>

      {approveError && (
        <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
          {approveError}
        </div>
      )}

      {hasChecklist && (
        <ol
          className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2"
          aria-label={`Setup checklist, ${summary.doneSteps} of ${summary.totalSteps} done`}
        >
          {steps.map((st) => (
            <li key={st.step} className="flex items-start gap-2 text-xs min-w-0">
              <StepIcon status={st.status} stuck={st.stuck} />
              <div className="min-w-0">
                <span className={st.status === 'done' ? 'text-slate-800' : st.status === 'pending' ? 'text-slate-400' : 'text-slate-700'}>
                  {st.label}
                  {OPTIONAL_STEPS.has(st.step) && <span className="text-slate-400"> (optional)</span>}
                </span>
                {(st.status === 'failed' || st.status === 'skipped') && st.last_error && (
                  <p
                    className={`text-[11px] leading-snug break-words ${
                      st.stuck ? 'text-rose-700' : st.status === 'skipped' ? 'text-slate-500' : 'text-amber-700'
                    }`}
                  >
                    {st.stuck ? 'Stopped, needs you: ' : st.status === 'skipped' ? 'Skipped: ' : `Retrying (attempt ${st.attempts}): `}
                    {st.last_error}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function DomainsDnsTab() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [showGuide, setShowGuide] = useState(false)

  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const modalRef = useModalA11y<HTMLDivElement>(isAddModalOpen, () => setIsAddModalOpen(false))
  const [newDomain, setNewDomain] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [approving, setApproving] = useState<string | null>(null)
  const [approveError, setApproveError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res = await fetch('/api/domains', { cache: 'no-store' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)
      setOverview(body as Overview)
      setSelected((current) =>
        current && body.domains.some((d: SendingDomainReport) => d.domain === current)
          ? current
          : body.domains[0]?.domain ?? null
      )
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault()
    const domain = newDomain.trim().toLowerCase()
    if (!domain) return
    setAdding(true)
    setAddError(null)
    try {
      const res = await fetch('/api/domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)
      setIsAddModalOpen(false)
      setNewDomain('')
      setSelected(domain)
      await load()
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err))
    } finally {
      setAdding(false)
    }
  }

  const handleApprove = async (domain: string) => {
    setApproving(domain)
    setApproveError(null)
    try {
      const res = await fetch('/api/domains/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.status === 403) throw new Error('Only an admin can approve a domain for sending.')
      if (!res.ok || !body.ok) throw new Error(body.error || `Request failed (HTTP ${res.status})`)
      await load()
    } catch (err) {
      setApproveError(err instanceof Error ? err.message : String(err))
    } finally {
      setApproving(null)
    }
  }

  const domains = overview?.domains ?? []
  const current = domains.find((d) => d.domain === selected) || domains[0]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#3382F9]" />
            <span>Sending Domains & DNS Authentication</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Every domain on the mail server, checked live against public DNS and the DKIM key the server actually signs with.
          </p>
          {overview && (
            <p className="text-[11px] text-slate-400 mt-1 font-mono">
              mail host {overview.mailHost} · sending IP {overview.sendingIp || 'unresolved'}
              {domains[0] && ` · checked ${formatTime(domains[0].checkedAt)}`}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="px-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
            <span>Porkbun guide</span>
            {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Checking…' : 'Re-check'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddError(null)
              setIsAddModalOpen(true)
            }}
            className="px-3.5 py-1.5 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Domain</span>
          </button>
        </div>
      </div>

      {/* Porkbun guide */}
      {showGuide && (
        <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Adding records at Porkbun</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">1. Host field</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                Domain Management → DNS. For <code className="font-mono">@</code> leave Host empty; otherwise enter only the part shown
                (e.g. <code className="font-mono">dkim._domainkey</code>, <code className="font-mono">_dmarc</code>) — Porkbun appends the domain.
              </p>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">2. Paste values exactly</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                Use Copy on each row. TXT answers go in unquoted. For MX, put <code className="font-mono">10</code> in Priority and the host in Answer.
                Replace any value marked Fix rather than adding a second record.
              </p>
            </div>
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">3. Re-check</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                Porkbun changes usually show up within 5–10 minutes. Press Re-check; a row turns Valid only when public DNS returns the right value.
              </p>
            </div>
          </div>
        </div>
      )}

      {overview && !overview.mailcowReachable && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            The mail server&apos;s API didn&apos;t answer, so this list only shows domains that have mailboxes and DKIM keys can&apos;t be compared with
            the signing key.
          </span>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>Couldn&apos;t check domains: {loadError}</span>
        </div>
      )}

      {loading && !overview && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-white/70 border border-slate-200 animate-pulse" />
          ))}
        </div>
      )}

      {/* Domain cards */}
      {domains.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {domains.map((d) => {
            const isSelected = d.domain === current?.domain
            const state = cardBadge(d)
            const dns = dnsBadge(d)
            const bl = blocklistSummary(d)
            const dmarc = dmarcSummary(d)
            const sendingBoxes = d.mailboxes.filter((m) => m.status !== 'paused')
            const firstBox = sendingBoxes[0] || d.mailboxes[0]
            return (
              <button
                type="button"
                key={d.domain}
                onClick={() => setSelected(d.domain)}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                  isSelected
                    ? 'bg-white border-[#3382F9] shadow-md ring-2 ring-[#3382F9]/20'
                    : 'bg-white/80 border-slate-200 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-bold text-xs text-slate-900 truncate">{d.domain}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      DKIM selector:{' '}
                      <code className="font-mono text-slate-600">{d.dkimSelector || (d.inMailcow === false ? 'not on mail server' : '—')}</code>
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${STATUS_STYLES[dns.status]}`}>
                    <StatusIcon status={dns.status} />
                    {dns.label}
                  </span>
                </div>

                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${state.className}`}>
                  <state.Icon className="w-3 h-3" />
                  {state.label}
                </span>

                <dl className="space-y-1 pt-2 border-t border-slate-100 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Sent today</dt>
                    <dd className="font-mono font-semibold text-slate-900">
                      {d.state === 'active' ? `${d.sentToday} / ${d.dailyCapacity}` : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Warmup</dt>
                    <dd className="font-mono text-slate-700">
                      {firstBox && firstBox.rampDay !== null
                        ? `day ${firstBox.rampDay} · ${firstBox.dailyCap}/day${firstBox.targetCap ? ` → ${firstBox.targetCap}` : ''}`
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Last {d.recent.windowDays} days</dt>
                    <dd className="font-mono text-slate-700">
                      {d.recent.sent} sent · {d.recent.bounced} bounced
                      {d.recent.bouncePercent !== null && ` (${d.recent.bouncePercent}%)`}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Blocklists</dt>
                    <dd className="flex items-center gap-1 text-slate-700">
                      <StatusIcon status={bl.status} />
                      {bl.text}
                    </dd>
                  </div>
                  {dmarc && (
                    <div className="flex justify-between gap-2" title={dmarc.detail}>
                      <dt className="text-slate-500">DMARC reports</dt>
                      <dd className="flex items-center gap-1 text-slate-700 text-right">
                        {dmarc.status && <StatusIcon status={dmarc.status} />}
                        {dmarc.text}
                      </dd>
                    </div>
                  )}
                </dl>
              </button>
            )
          })}
        </div>
      )}

      {overview && domains.length === 0 && !loadError && (
        <div className="p-6 rounded-2xl bg-white border border-slate-200 text-center text-xs text-slate-500">
          No sending domains found on the mail server. Add one to get its DNS records.
        </div>
      )}

      {/* Selected domain detail */}
      {current && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                DNS records for <span className="text-[#3382F9]">{current.domain}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {current.dnsStatus === 'verified'
                  ? 'Everything public DNS returns matches what the mail server needs.'
                  : 'Rows marked Fix or Check need a change at Porkbun. Expected values are copied exactly as they should be published.'}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Unsubscribe & tracking links in this domain&apos;s mail: <span className="font-mono">{current.linkBase}</span>
              </p>
            </div>
          </div>

          {current.registry && <SetupSection
            domain={current.domain}
            registry={current.registry}
            approving={approving === current.domain}
            approveError={approveError}
            onApprove={handleApprove}
          />}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                  <th className="py-2.5 px-3">Record</th>
                  <th className="py-2.5 px-3">Host</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Publish this value</th>
                  <th className="py-2.5 px-3">Public DNS now</th>
                  <th className="py-2.5 px-3 text-right">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {current.checks.map((rec) => {
                  const copyKey = `${current.domain}-${rec.type}`
                  const isCopied = copiedKey === copyKey
                  return (
                    <tr key={rec.type} className="align-top hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <RecordIcon type={rec.type} />
                          <span>{rec.type === 'LINKS' ? 'Links' : rec.type}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono">{rec.recordType}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-700">{rec.host}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLES[rec.status]}`}>
                          <StatusIcon status={rec.status} />
                          {STATUS_LABEL[rec.status]}
                        </span>
                      </td>
                      <td className="py-3 px-3 max-w-[260px]">
                        <div className="truncate font-mono text-slate-800 text-[11px]" title={rec.expected}>
                          {rec.expected}
                        </div>
                        <div className={`text-[10px] mt-1 leading-snug ${rec.status === 'valid' ? 'text-slate-400' : rec.status === 'warning' ? 'text-amber-700' : 'text-rose-700'}`}>
                          {rec.detail}
                        </div>
                      </td>
                      <td className="py-3 px-3 max-w-[240px]">
                        {rec.current.length === 0 ? (
                          <span className="text-[11px] italic text-slate-400">nothing published</span>
                        ) : (
                          rec.current.map((v, i) => (
                            <div
                              key={i}
                              className={`truncate font-mono text-[11px] ${rec.status === 'valid' ? 'text-emerald-700' : 'text-slate-700'}`}
                              title={v}
                            >
                              {v}
                            </div>
                          ))
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {/* Placeholders like "(mail server unreachable…)" aren't values to publish. */}
                        {!/^[(]|^Generate /.test(rec.expected) && (
                        <button
                          type="button"
                          onClick={() => handleCopy(rec.expected, copyKey)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                          title="Copy the value to publish"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-success-strong font-semibold">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Mailboxes on this domain */}
          <div className="pt-2 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Mailboxes on {current.domain}</h4>
            {current.mailboxes.length === 0 ? (
              <p className="text-xs text-slate-500">
                None yet. Create one under Settings → Mailboxes once the DNS rows above are Valid.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead>
                    <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-1.5 pr-3">Mailbox</th>
                      <th className="py-1.5 pr-3">Status</th>
                      <th className="py-1.5 pr-3">Warmup day</th>
                      <th className="py-1.5 pr-3">Today</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                    {current.mailboxes.map((m) => (
                      <tr key={m.email}>
                        <td className="py-1.5 pr-3 text-slate-800">{m.email}</td>
                        <td className="py-1.5 pr-3 font-sans">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              m.status === 'paused' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {m.status === 'paused' ? 'Paused' : m.status === 'warming' ? 'Warming' : 'Active'}
                          </span>
                        </td>
                        <td className="py-1.5 pr-3 text-slate-700">{m.rampDay ?? '—'}</td>
                        <td className="py-1.5 pr-3 text-slate-700">
                          {m.status === 'paused' ? '—' : `${m.sentToday} / ${m.dailyCap ?? '—'}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Blocklist detail */}
          {current.blocklists.listings.length > 0 && (
            <div className="pt-2 space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Blocklist lookups</h4>
              <div className="flex flex-wrap gap-1.5">
                {current.blocklists.listings.map((l, i) => {
                  const status: DnsCheck['status'] = l.status === 'clean' ? 'valid' : l.status === 'listed' ? 'invalid' : 'warning'
                  return (
                    <span
                      key={`${l.list}-${l.target}-${i}`}
                      title={l.details}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_STYLES[status]}`}
                    >
                      <StatusIcon status={status} />
                      {l.list}
                      {l.target && <span className="font-mono font-normal opacity-70">{l.target}</span>}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add domain modal */}
      {isAddModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !adding) setIsAddModalOpen(false)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs"
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-domain-modal-title"
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 max-w-md w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#3382F9] flex items-center justify-center">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="add-domain-modal-title" className="text-sm font-bold text-slate-900">
                    Add sending domain
                  </h3>
                  <p className="text-[11px] text-slate-500">Creates it on the mail server with a 2048-bit DKIM key</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                disabled={adding}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDomain} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="new-domain" className="text-xs font-bold text-slate-800 block">
                  Domain you own <span className="text-danger-strong">*</span>
                </label>
                <input
                  id="new-domain"
                  type="text"
                  required
                  placeholder="e.g. getgatewaysglobal.co"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 font-mono"
                />
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Buy it at Porkbun first. After adding, publish the records shown here, wait for every row to turn Valid, then create
                  mailboxes on it. New domains start warming at 20 emails/day per mailbox.
                </p>
              </div>

              {addError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700">{addError}</div>
              )}

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={adding}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {adding && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  {adding ? 'Adding…' : 'Add domain'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
