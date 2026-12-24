'use client'

import React, { useEffect, useState } from 'react'
import {
  useLeadsStore,
  type Lead,
  type LeadStatus,
} from '@/lib/leads-store'
import { CsvUploadModal } from '@/components/leads/CsvUploadModal'
import { SegmentsManager } from '@/components/leads/SegmentsManager'
import { SubscribersTableView } from '@/components/leads/SubscribersTableView'
import {
  Users,
  UploadCloud,
  Download,
  UserPlus,
  ShieldCheck,
  Ban,
  BadgeCheck,
  CheckCircle2,
  X,
  Building2,
  Mail,
  Phone,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { lookupHistory } from '@/lib/verification-history'
import type { MailboxCheck } from '@/lib/mailbox-verdict'
import { fetchAllSuppressions } from '@/lib/supabase'

export default function LeadsPage() {
  const { leads, addLeads, exportLeadsCsv, loadRealData, loaded, loadError } = useLeadsStore()

  // suppression_list is what actually blocks a send (checked by email, across
  // every sending domain). leads.status is never updated by bounces or
  // unsubscribes, so the cards used to show ~100% "clean".
  const [suppressions, setSuppressions] = useState<Map<string, string> | null>(null)
  const [suppressionError, setSuppressionError] = useState<string | null>(null)
  useEffect(() => {
    loadRealData()
    fetchAllSuppressions()
      .then((rows) => setSuppressions(new Map(rows.map((r) => [r.email.toLowerCase(), r.reason]))))
      .catch((err) => setSuppressionError(err instanceof Error ? err.message : String(err)))
  }, [loadRealData])

  const [history, setHistory] = useState<{ checks: Map<string, MailboxCheck>; excluded: Map<string, string> }>()
  const [historyError, setHistoryError] = useState(false)
  useEffect(() => {
    if (!loaded) return
    const controller = new AbortController()
    const excluded = new Map<string, string>()
    setHistory(undefined)
    setHistoryError(false)
    lookupHistory(leads.map(lead => lead.email), controller.signal, excluded)
      .then(checks => { if (!controller.signal.aborted) setHistory({ checks, excluded }) })
      .catch(() => { if (!controller.signal.aborted) setHistoryError(true) })
    return () => controller.abort()
  }, [leads, loaded])

  // Modal controls
  const [csvModalOpen, setCsvModalOpen] = useState(false)
  const [addContactModalOpen, setAddContactModalOpen] = useState(false)
  const [importNotification, setImportNotification] = useState<string | null>(null)

  // New Contact Form State
  const [newContact, setNewContact] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    company: '',
    status: 'active' as LeadStatus,
    tags: '',
  })

  // Summary row
  const totalLeadsCount = leads.length
  const suppressedLeads = suppressions ? leads.filter((l) => suppressions.has(l.email.toLowerCase())) : []
  const suppressedByReason = suppressedLeads.reduce<Record<string, number>>((acc, l) => {
    const reason = suppressions?.get(l.email.toLowerCase()) || 'other'
    acc[reason] = (acc[reason] || 0) + 1
    return acc
  }, {})
  // Mailable = would be queued by "send to all active leads": status active
  // and not suppressed.
  const mailableCount = suppressions && history
    ? leads.filter((l) => l.status === 'active' && history.checks.get(l.email.toLowerCase())?.verdict === 'deliverable' && !suppressions.has(l.email.toLowerCase())).length
    : null
  const priorReplies = history && [...history.excluded.values()].filter(source => source === 'reply').length
  const notActiveCount = leads.filter((l) => l.status !== 'active').length
  const reasonLabel: Record<string, string> = {
    hard_bounce: 'hard bounce',
    complaint: 'complaint',
    unsubscribe: 'unsubscribed',
    manual: 'manual',
  }

  // Handle CSV Import Completion
  const handleImportComplete = (summary: { inserted: number; skipped: number }) => {
    setImportNotification(
      `Saved ${summary.inserted.toLocaleString()} new contacts` +
        (summary.skipped > 0 ? ` (${summary.skipped.toLocaleString()} already in the list, left unchanged).` : '.')
    )
    setTimeout(() => setImportNotification(null), 8000)
  }

  // Handle Add Contact Form Submission
  const handleAddContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newContact.email.trim()) return

    const createdLead: Lead = {
      id: `lead-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      firstName: newContact.firstName.trim(),
      lastName: newContact.lastName.trim(),
      email: newContact.email.trim().toLowerCase(),
      phone: newContact.phone.trim(),
      company: newContact.company.trim(),
      status: newContact.status,
      score: 0,
      tags: newContact.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      lastActivity: '',
      customFields: {
        source: 'Manual entry',
      },
    }

    try {
      const { inserted } = await addLeads([createdLead])
      setImportNotification(
        inserted > 0
          ? `Added ${createdLead.email}.`
          : `${createdLead.email} is already in your list; it was left unchanged.`
      )
      setAddContactModalOpen(false)
      setNewContact({ firstName: '', lastName: '', email: '', phone: '', company: '', status: 'active', tags: '' })
    } catch (err) {
      setImportNotification(err instanceof Error ? err.message : String(err))
    }
    setTimeout(() => setImportNotification(null), 6000)
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Import Notification Banner */}
      {importNotification && (
        <div className="p-4 rounded-2xl bg-success-subtle border border-success/30 text-success-strong flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-success-strong shrink-0" />
            <span className="text-xs font-bold">{importNotification}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportNotification(null)}
            className="p-1 text-success-strong hover:bg-success/20 rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="ops-heading">
        <div><h1>Leads and suppression</h1><p>Review current mailbox evidence, prior replies and exclusions before selecting an audience.</p></div>
        {/* Top Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportLeadsCsv}
            className="px-4 py-2 rounded-full text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200/80 text-slate-700 shadow-xs flex items-center gap-1.5 transition-all hover:shadow"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="px-4 py-2 rounded-full text-xs font-semibold bg-[#EBF3FE] hover:bg-[#DCEBFE] text-[#3382F9] border border-[#3382F9]/20 flex items-center gap-1.5 transition-all shadow-xs"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Import Contacts (CSV/XLSX)</span>
          </button>

          <button
            type="button"
            onClick={() => setAddContactModalOpen(true)}
            className="dispatch-pill-dark px-4 sm:px-5 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#3382F9]" />
            <span>Add Contact</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          Couldn&apos;t load all leads ({loadError}). The list below may be incomplete.
        </div>
      )}

      {historyError && <div className="ops-notice" data-tone="danger">Verification history is unavailable. Refresh to retry.</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard title="Leads" icon={<Users className="w-3.5 h-3.5" />} value={loaded ? totalLeadsCount.toLocaleString() : '—'}>
          Contacts in the lead list.
          {notActiveCount > 0 && ` ${notActiveCount.toLocaleString()} have a status other than active.`}
        </SummaryCard>

        <SummaryCard
          title="Eligible"
          icon={<CheckCircle2 className="w-3.5 h-3.5" />}
          value={!loaded || mailableCount === null ? '—' : mailableCount.toLocaleString()}
        >
          Active, verified and clear of replies and suppression.
        </SummaryCard>

        <SummaryCard
          title="Suppressed"
          icon={<Ban className="w-3.5 h-3.5" />}
          value={suppressionError ? '?' : !loaded || !suppressions ? '—' : suppressedLeads.length.toLocaleString()}
        >
          {suppressionError
            ? `Couldn't read the suppression list: ${suppressionError}`
            : suppressions
              ? suppressedLeads.length > 0
                ? `Never mailed: ${Object.entries(suppressedByReason)
                    .map(([r, n]) => `${n.toLocaleString()} ${reasonLabel[r] || r}`)
                    .join(', ')}. ${suppressions.size.toLocaleString()} addresses suppressed in total.`
                : `None of these leads are suppressed (${suppressions.size.toLocaleString()} addresses suppressed in total).`
              : 'Checking the suppression list…'}
        </SummaryCard>

        <SummaryCard
          title="Prior replies"
          icon={<BadgeCheck className="w-3.5 h-3.5" />}
          value={priorReplies !== undefined ? priorReplies.toLocaleString() : '—'}
        >
          Previous respondents excluded from new outreach. Suppression takes precedence.
        </SummaryCard>
      </div>

      {/* Segments Manager Component */}
      <SegmentsManager />

      {/* Subscribers Table View Component */}
      <SubscribersTableView history={history} />

      {/* CSV Upload Modal */}
      <CsvUploadModal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        onImportComplete={handleImportComplete}
      />

      {/* Add Contact Modal */}
      <Dialog open={addContactModalOpen} onOpenChange={setAddContactModalOpen}>
        <DialogContent open={addContactModalOpen} className="sm:max-w-lg rounded-3xl p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#3382F9]" />
              Add Single Contact
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Manually enroll a lead into your dispatch routing registry with phone and deliverability attributes.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddContactSubmit} className="space-y-3.5 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">First Name</label>
                <input
                  type="text"
                  required
                  placeholder="Alex"
                  value={newContact.firstName}
                  onChange={(e) => setNewContact({ ...newContact, firstName: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Last Name</label>
                <input
                  type="text"
                  required
                  placeholder="Morgan"
                  value={newContact.lastName}
                  onChange={(e) => setNewContact({ ...newContact, lastName: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Email Address</label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    placeholder="alex@enterprise.io"
                    value={newContact.email}
                    onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Phone Number</label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="+1 (415) 890-2134"
                    value={newContact.phone}
                    onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Company</label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Acme Corp"
                    value={newContact.company}
                    onChange={(e) => setNewContact({ ...newContact, company: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Status</label>
                <select
                  value={newContact.status}
                  onChange={(e) => setNewContact({ ...newContact, status: e.target.value as LeadStatus })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none bg-white"
                >
                  <option value="active">Active</option>
                  <option value="callback-requested">Callback requested (not emailed)</option>
                  <option value="bounced">Bounced</option>
                  <option value="unsubscribed">Opted-Out</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Tags (comma-separated)</label>
                <input
                  type="text"
                  placeholder="optional"
                  value={newContact.tags}
                  onChange={(e) => setNewContact({ ...newContact, tags: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddContactModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dispatch-pill-dark px-5 py-2 text-xs font-semibold"
              >
                Create Contact
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SummaryCard({
  title,
  icon,
  value,
  children,
}: {
  title: string
  icon: React.ReactNode
  value: string
  children: React.ReactNode
}) {
  return (
    <div className="dispatch-card p-5 flex flex-col justify-between group">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">{title}</span>
        <span className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[#3382F9]">{icon}</span>
      </div>
      <div className="mt-4">
        <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{value}</div>
        <div className="mt-1.5 text-[11px] leading-snug text-slate-500">{children}</div>
      </div>
    </div>
  )
}
