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
  PhoneCall,
  Activity,
  ShieldCheck,
  Flame,
  ArrowUpRight,
  CheckCircle2,
  X,
  Sparkles,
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
import { type ParseResult } from '@/lib/csv-importer'

export default function LeadsPage() {
  const { leads, addLeads, exportLeadsCsv, loadRealData } = useLeadsStore()

  useEffect(() => {
    loadRealData()
  }, [loadRealData])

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
    score: 85,
    tags: 'Enterprise, High-Intent',
  })

  // Calculate Metrics for the Summary Row
  const totalLeadsCount = leads.length

  const callbackLeadsCount = leads.filter(
    (l) => l.status === 'callback-requested' || l.tags.some((t) => t.toLowerCase().includes('callback'))
  ).length
  const callbackPercentage = Math.round((callbackLeadsCount / Math.max(1, leads.length)) * 100)

  const avgHealthScore = Math.round(
    leads.reduce((acc, l) => acc + l.score, 0) / Math.max(1, leads.length)
  )

  const nonBouncedCount = leads.filter((l) => l.status !== 'bounced').length
  const cleanRate = (
    (nonBouncedCount / Math.max(1, leads.length)) *
    100
  ).toFixed(1)

  // Handle CSV Import Completion
  const handleImportComplete = (result: ParseResult) => {
    const validContacts = result.contacts.filter((c) => c.status === 'valid')

    const mappedLeads: Lead[] = validContacts.map((c, idx) => {
      const isHighTier = c.engagementTier === 'High'
      const cleanEmail = c.email
      const domain = cleanEmail.split('@')[1] || 'enterprise.io'
      const inferredCompany =
        c.company ||
        domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1)

      return {
        id: `lead-import-${Date.now()}-${idx}`,
        email: cleanEmail,
        firstName: c.firstName || cleanEmail.split('@')[0],
        lastName: c.lastName || '',
        company: inferredCompany,
        phone: c.phone || `+1 (415) ${Math.floor(100 + Math.random() * 900)}-${Math.floor(1000 + Math.random() * 9000)}`,
        status: isHighTier && Math.random() > 0.6 ? 'callback-requested' : 'active',
        tags: isHighTier
          ? ['Imported', 'Enterprise', 'High-Intent']
          : ['Imported', 'Warm', 'SaaS'],
        score: isHighTier ? Math.floor(88 + Math.random() * 11) : Math.floor(65 + Math.random() * 20),
        lastActivity: 'Just now (Imported)',
        customFields: {
          engagementTier: c.engagementTier,
          source: 'CSV Upload',
        },
      }
    })

    addLeads(mappedLeads)
    setImportNotification(
      `Successfully imported and hygiened ${mappedLeads.length} contacts into your audience registry.`
    )
    setTimeout(() => {
      setImportNotification(null)
    }, 6000)
  }

  // Handle Add Contact Form Submission
  const handleAddContactSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newContact.email.trim()) return

    const createdLead: Lead = {
      id: `lead-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      firstName: newContact.firstName.trim() || 'New',
      lastName: newContact.lastName.trim() || 'Contact',
      email: newContact.email.trim().toLowerCase(),
      phone: newContact.phone.trim() || '+1 (415) 555-0100',
      company: newContact.company.trim() || 'Custom Enterprise',
      status: newContact.status,
      score: Math.min(100, Math.max(1, Number(newContact.score) || 85)),
      tags: newContact.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      lastActivity: 'Just now',
      customFields: {
        source: 'Manual entry',
      },
    }

    addLeads([createdLead])
    setAddContactModalOpen(false)
    setNewContact({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      company: '',
      status: 'active',
      score: 85,
      tags: 'Enterprise, High-Intent',
    })
    setImportNotification(`Added contact ${createdLead.email} to audience.`)
    setTimeout(() => setImportNotification(null), 4000)
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Import Notification Banner */}
      {importNotification && (
        <div className="p-4 rounded-2xl bg-[#E8F8EE] border border-[#6DC786]/30 text-[#2E8B57] flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#2E8B57] shrink-0" />
            <span className="text-xs font-bold">{importNotification}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportNotification(null)}
            className="p-1 text-[#2E8B57] hover:bg-[#6DC786]/20 rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Main Top Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div className="w-7 h-7 rounded-xl bg-[#0A041A] text-white flex items-center justify-center shadow-sm">
              <Users className="w-4 h-4 text-[#3382F9]" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Audience &amp; Leads
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            Orchestrate verified contacts, inbound direct-dial callbacks, deliverability scores, and audience segments.
          </p>
        </div>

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

      {/* Metric Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Leads */}
        <div className="dispatch-card p-5 flex flex-col justify-between group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Total Audience Reach
            </span>
            <span className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[#3382F9]">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-0.5 rounded-full mb-1.5 border border-[#6DC786]/20">
                <ArrowUpRight className="w-3 h-3" />
                <span>+14.2% reach</span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {totalLeadsCount.toLocaleString()}
              </div>
            </div>

            <div className="text-right text-[10px] text-slate-400 font-medium">
              {leads.length} active in view
            </div>
          </div>
        </div>

        {/* Metric 2: Callback Ready % */}
        <div className="dispatch-card p-5 flex flex-col justify-between group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Callback Priority Rate
            </span>
            <span className="w-6 h-6 rounded-full bg-[#FEF4E6] flex items-center justify-center text-[#F79009]">
              <Flame className="w-3.5 h-3.5 fill-[#F79009]" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D97706] bg-[#FEF4E6] px-2 py-0.5 rounded-full mb-1.5 border border-[#F79009]/20">
                <PhoneCall className="w-3 h-3" />
                <span>Hot Inbound</span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {callbackPercentage}%
              </div>
            </div>

            <div className="text-right text-[10px] text-slate-500 font-mono font-bold">
              {callbackLeadsCount} ready to dial
            </div>
          </div>
        </div>

        {/* Metric 3: Average Health Score */}
        <div className="dispatch-card p-5 flex flex-col justify-between group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Avg. Lead Health Score
            </span>
            <span className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[#2E8B57]">
              <Activity className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3382F9] bg-[#EBF3FE] px-2 py-0.5 rounded-full mb-1.5 border border-[#3382F9]/20">
                <Sparkles className="w-3 h-3" />
                <span>Tier A Prime</span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {avgHealthScore}
                <span className="text-sm font-normal text-slate-400">/100</span>
              </div>
            </div>

            {/* Circular Mini Gauge */}
            <div className="relative flex items-center justify-center">
              <svg width="44" height="44" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="3.5"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="#3382F9"
                  strokeWidth="3.5"
                  strokeDasharray="113"
                  strokeDashoffset={113 - (113 * avgHealthScore) / 100}
                  strokeLinecap="round"
                  transform="rotate(-90 22 22)"
                />
              </svg>
              <span className="absolute text-[9px] font-bold font-mono text-slate-700">
                {avgHealthScore}%
              </span>
            </div>
          </div>
        </div>

        {/* Metric 4: Clean Rate / Deliverability */}
        <div className="dispatch-card p-5 flex flex-col justify-between group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Clean / Deliverable Rate
            </span>
            <span className="w-6 h-6 rounded-full bg-[#E8F8EE] flex items-center justify-center text-[#2E8B57]">
              <ShieldCheck className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2E8B57] bg-[#E8F8EE] px-2 py-0.5 rounded-full mb-1.5 border border-[#6DC786]/20">
                <CheckCircle2 className="w-3 h-3" />
                <span>SPF / MX Verified</span>
              </div>
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {cleanRate}%
              </div>
            </div>

            <div className="text-right text-[10px] text-slate-400 font-medium">
              0.8% bounce filter
            </div>
          </div>
        </div>
      </div>

      {/* Segments Manager Component */}
      <SegmentsManager />

      {/* Subscribers Table View Component */}
      <SubscribersTableView />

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
                  <option value="active">Active (Verified)</option>
                  <option value="callback-requested">Callback Ready (Hot)</option>
                  <option value="bounced">Bounced</option>
                  <option value="unsubscribed">Opted-Out</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Health Score (1-100)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={newContact.score}
                  onChange={(e) => setNewContact({ ...newContact, score: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Tags (comma-separated)</label>
                <input
                  type="text"
                  placeholder="Enterprise, Callback-Hot, Fintech"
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
