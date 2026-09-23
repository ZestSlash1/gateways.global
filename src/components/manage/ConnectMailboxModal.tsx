'use client'

import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useCampaignStore } from '@/lib/campaign-store'
import { WARMUP_START_CAP, WARMUP_TARGET_CAP } from '@/lib/warmup-guard'
import {
  Mail,
  ShieldCheck,
  Flame,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Lock,
  Sparkles,
  Globe,
  CheckSquare,
  Square,
} from 'lucide-react'

export interface ConnectMailboxModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMailboxCreated?: (email: string) => void
}

type DomainOption = { domain: string; state: 'active' | 'resting' | 'no_mailboxes' }

/**
 * Creates real mailboxes on the mail server (mailcow) across selected sending
 * domains and registers them for sending with day-1 warmup caps.
 */
export function ConnectMailboxModal({ open, onOpenChange, onMailboxCreated }: ConnectMailboxModalProps) {
  const { createGatewayMailbox } = useCampaignStore()

  const [domains, setDomains] = useState<DomainOption[]>([])
  const [domainsError, setDomainsError] = useState<string | null>(null)
  const [selectedDomains, setSelectedDomains] = useState<string[]>([])
  const [prefix, setPrefix] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setDomainsError(null)
    fetch('/api/domains?view=names', { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok || !body.ok) throw new Error(body.error || `HTTP ${res.status}`)
        return body.domains as DomainOption[]
      })
      .then((list) => {
        if (cancelled) return
        setDomains(list)
        // Default to all active (non-resting) domains
        const activeDomains = list.filter((d) => d.state !== 'resting').map((d) => d.domain)
        setSelectedDomains((current) => {
          if (current.length > 0) return current
          if (activeDomains.length > 0) return activeDomains
          return list[0]?.domain ? [list[0].domain] : []
        })
      })
      .catch((err) => !cancelled && setDomainsError(err instanceof Error ? err.message : String(err)))
    return () => {
      cancelled = true
    }
  }, [open])

  const resetForm = () => {
    setPrefix('')
    setDisplayName('')
    setIsCreating(false)
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  const handleClose = () => {
    if (isCreating) return
    resetForm()
    onOpenChange(false)
  }

  const toggleDomain = (domain: string) => {
    setSelectedDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    )
  }

  const selectAllActive = () => {
    const active = domains.filter((d) => d.state !== 'resting').map((d) => d.domain)
    setSelectedDomains(active)
  }

  const deselectAll = () => {
    setSelectedDomains([])
  }

  const cleanPrefix = prefix.trim().toLowerCase().replace(/^@+/, '').replace(/@.*$/, '')

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    if (!cleanPrefix) {
      setErrorMessage('Enter the part before the @ (e.g. hello, team, sales).')
      return
    }
    if (selectedDomains.length === 0) {
      setErrorMessage('Select at least one sending domain.')
      return
    }

    setIsCreating(true)
    const res = await createGatewayMailbox(
      cleanPrefix,
      displayName.trim() || cleanPrefix,
      selectedDomains
    )
    setIsCreating(false)

    if (!res.success) {
      let errText = res.error || 'The mail server did not create the mailbox.'
      if (res.failed && res.failed.length > 0) {
        errText = res.failed.map((f) => `${f.domain}: ${f.error}`).join('; ')
      }
      setErrorMessage(errText)
      return
    }

    const createdEmails = res.mailboxes?.map((m) => m.email) || []
    const createdCount = res.count || createdEmails.length
    let successText = `${createdCount} mailbox${createdCount > 1 ? 'es' : ''} created (${createdEmails.join(', ')}). Warming starts at ${WARMUP_START_CAP} emails/day.`

    if (res.skipped && res.skipped.length > 0) {
      const skippedNote = res.skipped.map((s) => `${s.domain} (already exists)`).join(', ')
      successText += ` Note: skipped ${skippedNote}.`
    }

    setSuccessMessage(successText)
    if (createdEmails[0]) {
      onMailboxCreated?.(createdEmails[0])
    }

    setTimeout(() => {
      resetForm()
      onOpenChange(false)
    }, 1500)
  }

  const hasRestingSelected = selectedDomains.some(
    (dom) => domains.find((d) => d.domain === dom)?.state === 'resting'
  )

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        open={open}
        showCloseButton={false}
        className="w-[95vw] sm:max-w-xl max-h-[90vh] overflow-y-auto p-4 sm:p-7 glass border-white/60 shadow-2xl rounded-3xl bg-white/95 backdrop-blur-xl transition-all"
      >
        <DialogHeader className="space-y-3 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#0A041A] via-[#1E1238] to-[#3382F9] flex items-center justify-center text-white shadow-md shadow-indigo-950/20">
                <Mail className="w-5 h-5 text-indigo-200" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  Create sending mailbox
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Provision across selected sending domains on Mailcow with pooled 10 GB quota and DKIM keys.
                </DialogDescription>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={isCreating}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </DialogHeader>

        <form onSubmit={handleCreate} className="space-y-4 pt-3">
          {/* Sending Domains Multi-Select */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>Sending domains ({selectedDomains.length} selected)</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllActive}
                  className="text-[11px] font-medium text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                >
                  Select all active
                </button>
                <span className="text-slate-300 text-xs">|</span>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto p-2 bg-slate-50 border border-slate-200 rounded-xl">
              {domains.length === 0 && (
                <div className="text-xs text-slate-400 p-2">
                  {domainsError ? 'Could not load domains' : 'Loading sending domains…'}
                </div>
              )}
              {domains.map((d) => {
                const isSelected = selectedDomains.includes(d.domain)
                const isResting = d.state === 'resting'
                return (
                  <div
                    key={d.domain}
                    onClick={() => toggleDomain(d.domain)}
                    className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer select-none text-xs ${
                      isSelected
                        ? 'bg-blue-50/80 border-blue-200 text-blue-950 font-medium'
                        : 'bg-white border-slate-200/70 text-slate-700 hover:bg-slate-100/60'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="font-mono">{d.domain}</span>
                    </div>
                    <div>
                      {isResting ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          Resting
                        </span>
                      ) : d.state === 'no_mailboxes' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          No mailboxes
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Active
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {hasRestingSelected && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                A resting domain is selected. New mailboxes created on a resting domain inherit its burned reputation.
              </p>
            )}
            {domainsError && <p className="text-[11px] text-rose-700">{domainsError}</p>}
          </div>

          {/* Mailbox Prefix */}
          <div className="space-y-1.5">
            <label htmlFor="mailbox-prefix" className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>Mailbox prefix</span>
              </span>
              <span className="text-[10px] text-slate-400">Letters, numbers, dots &amp; hyphens</span>
            </label>
            <div className="flex items-center">
              <Input
                id="mailbox-prefix"
                type="text"
                required
                placeholder="e.g. hello, invoicing, team"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                className="text-xs bg-slate-50 border-slate-200 rounded-xl h-10 font-mono focus:border-blue-500 focus:bg-white"
              />
            </div>
          </div>

          {/* Live Recipient Badges */}
          {cleanPrefix && selectedDomains.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600">
                Mailboxes to create ({selectedDomains.length}):
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 border border-slate-200/80 rounded-xl">
                {selectedDomains.map((dom) => (
                  <span
                    key={dom}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/60 text-indigo-900 text-xs font-mono font-medium"
                  >
                    <Mail className="w-3 h-3 text-indigo-500" />
                    <span>
                      {cleanPrefix}@{dom}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Display Name */}
          <div className="space-y-1.5">
            <label htmlFor="mailbox-name" className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                <span>Sender display name (optional)</span>
              </span>
              <span className="text-[10px] text-slate-400">Shown in recipient inboxes</span>
            </label>
            <Input
              id="mailbox-name"
              type="text"
              placeholder="e.g. Gateways Global Support"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="text-xs bg-slate-50 border-slate-200 rounded-xl h-10"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                <span>Warmup</span>
              </div>
              <div className="text-[10px] text-slate-500">
                Day 1 at {WARMUP_START_CAP}/day, +20% per clean day, up to {WARMUP_TARGET_CAP}/day
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Lock className="w-3.5 h-3.5 text-indigo-600" />
                <span>Credentials</span>
              </div>
              <div className="text-[10px] text-slate-500">10 GB pooled quota per box, passwords stored server-side</div>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isCreating}
              className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors text-center cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !cleanPrefix || selectedDomains.length === 0}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0A041A] via-[#1E1238] to-[#3382F9] hover:brightness-110 text-white text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Creating on mail server…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                  <span>
                    Create {selectedDomains.length > 0 ? selectedDomains.length : ''} mailbox
                    {selectedDomains.length > 1 ? 'es' : ''}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
