'use client'

import React, { useState } from 'react'
import {
  useSettingsStore,
  type DomainItem,
  type DnsRecord,
} from '@/lib/settings-store'
import { useModalA11y } from '@/components/ui/modal-trap'
import {
  Globe,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Server,
  KeyRound,
  FileText,
  Mail,
  HelpCircle,
} from 'lucide-react'

export function DomainsDnsTab() {
  const {
    domains,
    activeDomainId,
    setActiveDomainId,
    verifyDomain,
    addDomain,
    removeDomain,
  } = useSettingsStore()

  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const modalRef = useModalA11y<HTMLDivElement>(isAddModalOpen, () => setIsAddModalOpen(false))
  const [newDomainInput, setNewDomainInput] = useState('')
  const [newDkimSelector, setNewDkimSelector] = useState('default')
  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [showGuide, setShowGuide] = useState(false)
  const [selectedProviderGuide, setSelectedProviderGuide] = useState<'cloudflare' | 'route53' | 'godaddy' | 'namecheap'>('cloudflare')

  const selectedDomain = domains.find((d) => d.id === activeDomainId) || domains[0]

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleVerify = async (id: string) => {
    setVerifyingId(id)
    await verifyDomain(id)
    setVerifyingId(null)
  }

  const handleAddDomainSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newDomainInput.trim()) return
    addDomain(newDomainInput, newDkimSelector)
    setNewDomainInput('')
    setNewDkimSelector('default')
    setIsAddModalOpen(false)
  }

  const getRecordIcon = (type: DnsRecord['type']) => {
    switch (type) {
      case 'SPF':
        return <ShieldCheck className="w-3.5 h-3.5 text-[#3382F9]" />
      case 'DKIM':
        return <KeyRound className="w-3.5 h-3.5 text-[#F79009]" />
      case 'DMARC':
        return <FileText className="w-3.5 h-3.5 text-[#6DC786]" />
      case 'MX':
        return <Mail className="w-3.5 h-3.5 text-indigo-500" />
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Quick Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#3382F9]" />
            <span>Sending Domains & DNS Authentication</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure SPF, 2048-bit DKIM keys, DMARC enforcement policies, and return-path MX routing.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="px-3 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
            <span>Setup Guides</span>
            {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-3.5 py-1.5 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Domain</span>
          </button>
        </div>
      </div>

      {/* DNS Propagation Guides Accordion */}
      {showGuide && (
        <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-5 space-y-4 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                DNS Provider Setup Instructions
              </h3>
              <p className="text-xs text-slate-500">
                Step-by-step instructions for adding required TXT and MX records to avoid spam filtering.
              </p>
            </div>

            {/* Provider Tabs */}
            <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/80">
              {(['cloudflare', 'route53', 'godaddy', 'namecheap'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedProviderGuide(p)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    selectedProviderGuide === p
                      ? 'bg-[#0A041A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p === 'route53' ? 'Route 53' : p}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs">
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">1. DNS Proxy Bypass</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                {selectedProviderGuide === 'cloudflare'
                  ? 'Set Proxy status to "DNS Only" (Grey cloud). Cloudflare HTTP proxying breaks MX and DKIM authentication.'
                  : 'Ensure TTL is set to 300 seconds (5 min) during initial propagation testing.'}
              </p>
            </div>

            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">2. DKIM Key Splitting</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                {selectedProviderGuide === 'route53'
                  ? 'Route 53 requires quotes around 2048-bit keys: ("v=DKIM1;..." "k=rsa...").'
                  : 'Copy the full 2048-bit RSA public key string into a TXT record with host `default._domainkey`.'}
              </p>
            </div>

            <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
              <span className="font-bold text-slate-900 block">3. DMARC Quarantine</span>
              <p className="text-slate-600 text-[11px] leading-relaxed">
                We configure strict `p=reject` or `p=quarantine`. Warmup runs report deliverability telemetry daily.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Domain Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {domains.map((dom) => {
          const isSelected = dom.id === selectedDomain?.id
          const isVerifying = verifyingId === dom.id

          return (
            <div
              key={dom.id}
              onClick={() => setActiveDomainId(dom.id)}
              className={`p-4 rounded-2xl border transition-all cursor-pointer select-none space-y-3 ${
                isSelected
                  ? 'bg-white border-[#3382F9] shadow-md ring-2 ring-[#3382F9]/20'
                  : 'bg-white/80 border-slate-200 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-bold text-xs text-slate-900 truncate">
                      {dom.domain}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Selector: <code className="font-mono text-slate-600">{dom.dkimSelector || 'default'}</code>
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                    dom.status === 'verified'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : dom.status === 'warning'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {dom.status === 'verified' ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-3 h-3 text-amber-600" />
                  )}
                  {dom.status}
                </span>
              </div>

              {/* Reputation Gauge & Checked Info */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Domain Reputation:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {dom.reputationScore}%
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      dom.reputationScore >= 90
                        ? 'bg-[#6DC786]'
                        : dom.reputationScore >= 70
                        ? 'bg-[#F79009]'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${dom.reputationScore}%` }}
                  />
                </div>
              </div>

              {/* Action Button inside card */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {dom.lastChecked || 'Just now'}
                </span>

                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleVerify(dom.id)
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isVerifying ? 'animate-spin' : ''}`} />
                  <span>Verify</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Selected Domain Records Detail Table */}
      {selectedDomain && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  DNS Records for <span className="text-[#3382F9]">{selectedDomain.domain}</span>
                </h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                    selectedDomain.status === 'verified'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {selectedDomain.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Add each record exactly as specified in your DNS provider control panel.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifyingId === selectedDomain.id}
                onClick={() => handleVerify(selectedDomain.id)}
                className="px-3 py-1.5 rounded-xl bg-[#3382F9] hover:bg-[#276cd9] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifyingId === selectedDomain.id ? 'animate-spin' : ''}`} />
                <span>Verify All DNS Records</span>
              </button>

              {domains.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeDomain(selectedDomain.id)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  title="Remove Domain"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Records Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Host / Name</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Required Expected Value</th>
                  <th className="py-2.5 px-3">Current Resolved Value</th>
                  <th className="py-2.5 px-3 text-right">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {selectedDomain.records.map((rec) => {
                  const copyKey = `${selectedDomain.id}-${rec.id}`
                  const isCopied = copiedKey === copyKey

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/50 transition-colors">
                      {/* Record Type */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-sans font-bold text-slate-900">
                          {getRecordIcon(rec.type)}
                          <span>{rec.type}</span>
                        </div>
                      </td>

                      {/* Host Name */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1 text-slate-700">
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                            {rec.host}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3 font-sans">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                            rec.status === 'valid'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : rec.status === 'checking'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {rec.status === 'valid' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          ) : rec.status === 'checking' ? (
                            <RefreshCw className="w-3 h-3 text-blue-600 animate-spin" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                          )}
                          {rec.status}
                        </span>
                      </td>

                      {/* Expected Value */}
                      <td className="py-3 px-3 max-w-xs">
                        <div className="truncate text-slate-800 text-[11px]" title={rec.expectedValue}>
                          {rec.expectedValue}
                        </div>
                        {rec.description && (
                          <div className="text-[10px] font-sans text-slate-400 mt-0.5 line-clamp-1">
                            {rec.description}
                          </div>
                        )}
                      </td>

                      {/* Current Resolved Value */}
                      <td className="py-3 px-3 max-w-xs">
                        <div
                          className={`truncate text-[11px] ${
                            rec.status === 'valid'
                              ? 'text-emerald-700'
                              : rec.status === 'checking'
                              ? 'text-slate-400 italic'
                              : 'text-rose-600 font-semibold'
                          }`}
                          title={rec.currentValue || '(none)'}
                        >
                          {rec.currentValue || '(not resolved)'}
                        </div>
                      </td>

                      {/* Copy Action */}
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleCopy(rec.expectedValue, copyKey)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors inline-flex items-center gap-1 text-[11px] font-sans font-medium cursor-pointer"
                          title="Copy expected value"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-600 font-semibold">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add New Domain Modal */}
      {isAddModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-xs"
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-domain-modal-title"
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#3382F9] flex items-center justify-center">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="add-domain-modal-title" className="text-sm font-bold text-slate-900">Add Sending Domain</h3>
                  <p className="text-[11px] text-slate-500">Configure DNS verification records</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDomainSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 block">
                  Domain Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. outreach-gateway.com"
                  value={newDomainInput}
                  onChange={(e) => setNewDomainInput(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 block">
                  DKIM Selector Name
                </label>
                <input
                  type="text"
                  placeholder="default"
                  value={newDkimSelector}
                  onChange={(e) => setNewDkimSelector(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] focus:ring-2 focus:ring-[#3382F9]/20 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Standard selector is `default` or `k1`. DKIM record will query `[selector]._domainkey.[domain]`.
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer text-center justify-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold shadow-sm transition-all cursor-pointer text-center justify-center"
                >
                  Add & Generate Records
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
