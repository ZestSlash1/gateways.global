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
} from 'lucide-react'

export interface ConnectMailboxModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMailboxCreated?: (email: string) => void
}

type DomainOption = { domain: string; state: 'active' | 'resting' | 'no_mailboxes' }

/**
 * Creates a real mailbox on the mail server (mailcow) on one of the sending
 * domains and registers it for sending with a day-1 warmup cap.
 *
 * Previously this could only create mailboxes on the workspace domain
 * (gateways.global, now resting), and its "External account" mode saved a
 * mailbox row without credentials after showing scripted "verifying SMTP
 * AUTH" steps -- such a mailbox could never send.
 */
export function ConnectMailboxModal({ open, onOpenChange, onMailboxCreated }: ConnectMailboxModalProps) {
  const { createGatewayMailbox } = useCampaignStore()

  const [domains, setDomains] = useState<DomainOption[]>([])
  const [domainsError, setDomainsError] = useState<string | null>(null)
  const [sendingDomain, setSendingDomain] = useState('')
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
        // Default to a domain that is sending, never a resting one.
        setSendingDomain((current) => current || list.find((d) => d.state !== 'resting')?.domain || '')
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

  const selected = domains.find((d) => d.domain === sendingDomain)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const cleanPrefix = prefix.trim().toLowerCase().replace(/^@+/, '').replace(/@.*$/, '')
    if (!cleanPrefix) {
      setErrorMessage('Enter the part before the @ (e.g. hello, team, sales).')
      return
    }
    if (!sendingDomain) {
      setErrorMessage('Choose a sending domain.')
      return
    }

    const fullEmail = `${cleanPrefix}@${sendingDomain}`
    setIsCreating(true)
    const res = await createGatewayMailbox(cleanPrefix, displayName.trim() || cleanPrefix, sendingDomain)
    setIsCreating(false)
    if (!res.success) {
      setErrorMessage(res.error || 'The mail server did not create the mailbox.')
      return
    }

    setSuccessMessage(`${fullEmail} created. It starts warming at ${WARMUP_START_CAP} emails/day.`)
    onMailboxCreated?.(fullEmail)
    setTimeout(() => {
      resetForm()
      onOpenChange(false)
    }, 1200)
  }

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
                  Created on the mail server with a generated password; it signs with its domain&apos;s DKIM key.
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
          <div className="space-y-1.5">
            <label htmlFor="mailbox-domain" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-400" />
              <span>Sending domain</span>
            </label>
            <select
              id="mailbox-domain"
              value={sendingDomain}
              onChange={(e) => setSendingDomain(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl h-10 px-3 font-mono text-slate-800 focus:outline-none focus:border-blue-500"
            >
              {domains.length === 0 && <option value="">{domainsError ? 'Could not load domains' : 'Loading…'}</option>}
              {domains.map((d) => (
                <option key={d.domain} value={d.domain}>
                  {d.domain}
                  {d.state === 'resting' ? ' — resting (all mailboxes paused)' : d.state === 'no_mailboxes' ? ' — no mailboxes yet' : ''}
                </option>
              ))}
            </select>
            {selected?.state === 'resting' && (
              <p className="text-[11px] text-amber-700">
                This domain is resting after a reputation problem. A new mailbox here shares that reputation.
              </p>
            )}
            {domainsError && <p className="text-[11px] text-rose-700">{domainsError}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mailbox-prefix" className="text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>Mailbox address</span>
              </span>
              <span className="text-[10px] text-slate-400">Letters, numbers, dots &amp; hyphens</span>
            </label>
            <div className="flex items-center">
              <Input
                id="mailbox-prefix"
                type="text"
                required
                placeholder="e.g. hello or sales"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                className="text-xs bg-slate-50 border-slate-200 rounded-r-none rounded-l-xl h-10 font-mono focus:border-blue-500 focus:bg-white"
              />
              <div className="h-10 px-3.5 flex items-center bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl text-xs font-mono font-bold text-slate-700 shrink-0">
                @{sendingDomain || '…'}
              </div>
            </div>
          </div>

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
              placeholder="e.g. Gateways Global"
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
              <div className="text-[10px] text-slate-500">Password generated and stored server-side only</div>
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
              disabled={isCreating || !prefix.trim() || !sendingDomain}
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
                  <span>Create mailbox</span>
                </>
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
