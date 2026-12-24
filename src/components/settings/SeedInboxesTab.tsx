'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Inbox,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Key,
  ShieldCheck,
  RefreshCw,
  Loader2,
  ExternalLink,
  Globe,
  ToggleLeft,
  ToggleRight
} from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

export interface SeedAccountItem {
  id: string
  provider: string
  email: string
  imapHost: string
  imapPort: number
  active: boolean
  hasPassword: boolean
  createdAt: string
}

const PROVIDER_PRESETS: Record<string, { name: string; host: string; port: number; tip: string }> = {
  Gmail: {
    name: 'Gmail / Google Workspace',
    host: 'imap.gmail.com',
    port: 993,
    tip: 'Requires a 16-character App Password (Google Account → Security → 2-Step Verification → App passwords).',
  },
  Outlook: {
    name: 'Outlook / Hotmail / Office 365',
    host: 'outlook.office365.com',
    port: 993,
    tip: 'Works with Microsoft 365 / Exchange accounts with IMAP enabled or App Passwords.',
  },
  Yahoo: {
    name: 'Yahoo Mail / AOL',
    host: 'imap.mail.yahoo.com',
    port: 993,
    tip: 'Requires generating an App Password in Yahoo Account Security settings.',
  },
  iCloud: {
    name: 'Apple iCloud',
    host: 'imap.mail.me.com',
    port: 993,
    tip: 'Requires an app-specific password generated from appleid.apple.com.',
  },
  Custom: {
    name: 'Custom IMAP Provider',
    host: '',
    port: 993,
    tip: 'Enter your custom IMAP server host and port.',
  },
}

export function SeedInboxesTab() {
  const [seeds, setSeeds] = useState<SeedAccountItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)

  // Add Form state
  const [email, setEmail] = useState('')
  const [provider, setProvider] = useState('Gmail')
  const [imapHost, setImapHost] = useState(PROVIDER_PRESETS.Gmail.host)
  const [imapPort, setImapPort] = useState(PROVIDER_PRESETS.Gmail.port)
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadSeeds = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/seeds', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`)
      }
      setSeeds(data.seeds || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load seed accounts')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSeeds()
  }, [loadSeeds])

  const handleProviderChange = (newProvider: string) => {
    setProvider(newProvider)
    const preset = PROVIDER_PRESETS[newProvider]
    if (preset) {
      setImapHost(preset.host)
      setImapPort(preset.port)
    }
  }

  const handleEmailChange = (val: string) => {
    setEmail(val)
    const lower = val.toLowerCase().trim()
    if (lower.includes('@gmail') || lower.includes('@googlemail')) {
      handleProviderChange('Gmail')
    } else if (
      lower.includes('@outlook') ||
      lower.includes('@hotmail') ||
      lower.includes('@live') ||
      lower.includes('@msn')
    ) {
      handleProviderChange('Outlook')
    } else if (lower.includes('@yahoo') || lower.includes('@ymail') || lower.includes('@aol')) {
      handleProviderChange('Yahoo')
    } else if (lower.includes('@icloud') || lower.includes('@me.com') || lower.includes('@mac.com')) {
      handleProviderChange('iCloud')
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (!email.trim() || !email.includes('@')) {
      setFormError('Please enter a valid email address.')
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/seeds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          provider,
          imapHost: imapHost.trim(),
          imapPort: Number(imapPort),
          password: password.trim(),
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to add seed inbox')
      }

      setEmail('')
      setPassword('')
      setIsAddModalOpen(false)
      await loadSeeds()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error creating seed account')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleActive = async (seed: SeedAccountItem) => {
    try {
      const res = await fetch('/api/seeds', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: seed.id,
          active: !seed.active,
        }),
      })
      if (res.ok) {
        setSeeds((prev) => prev.map((s) => (s.id === seed.id ? { ...s, active: !s.active } : s)))
      }
    } catch (err) {
      console.error('[seeds] Failed to toggle active state:', err)
    }
  }

  const handleDelete = async (id: string, seedEmail: string) => {
    if (!confirm(`Are you sure you want to remove seed inbox ${seedEmail}?`)) return
    try {
      const res = await fetch(`/api/seeds?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        setSeeds((prev) => prev.filter((s) => s.id !== id))
      }
    } catch (err) {
      console.error('[seeds] Failed to delete seed:', err)
    }
  }

  const activeCount = seeds.filter((s) => s.active).length
  const gmailCount = seeds.filter((s) => s.provider === 'Gmail').length
  const outlookCount = seeds.filter((s) => s.provider === 'Outlook').length
  const yahooCount = seeds.filter((s) => s.provider === 'Yahoo').length
  const otherCount = seeds.length - (gmailCount + outlookCount + yahooCount)

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Inbox className="w-4 h-4 text-[#3382F9]" />
            <span>Seed Inboxes &amp; Counterparty Pool</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real external inboxes (Gmail, Outlook, Yahoo) monitored via IMAP. Used for autonomous warmup dialogue loops
            and verifying inbox vs. spam placement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadSeeds}
            disabled={isLoading}
            className="h-9 px-3 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setFormError(null)
              setIsAddModalOpen(true)
            }}
            className="h-9 px-3.5 text-xs gap-1.5 bg-[#0A041A] hover:bg-[#1E1238] text-white shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Seed Inbox</span>
          </Button>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Seeds</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{seeds.length}</div>
          <div className="text-[11px] text-success-strong font-medium mt-0.5">{activeCount} active in warmup pool</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span>Google / Gmail</span>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{gmailCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">App passwords / IMAP</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>Microsoft / Outlook</span>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{outlookCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Office365 / Hotmail</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-500" />
            <span>Yahoo / Other</span>
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{yahooCount + otherCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{yahooCount} Yahoo, {otherCount} custom</div>
        </div>
      </div>

      {/* Explanatory Notice */}
      <div className="bg-blue-50/60 border border-blue-200/80 p-4 rounded-xl flex items-start gap-3 text-xs text-blue-900">
        <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-blue-950">Why Real External Inboxes Matter for Warmup</div>
          <div className="text-blue-800 leading-relaxed">
            Major ESPs (Gmail, Microsoft, Yahoo) evaluate sender domain reputation based on real user interactions. When
            Conduit exchanges natural dialogue with these external accounts and marks incoming replies as safe, it proves
            to Google and Microsoft filters that real people engage with your messages.
          </div>
        </div>
      </div>

      {/* Seeds Table / List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">Configured External Inboxes</div>
          <div className="text-xs text-slate-400">{seeds.length} accounts</div>
        </div>

        {error && (
          <div className="p-5 text-center text-xs text-danger-strong bg-rose-50/50 flex items-center justify-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}

        {isLoading ? (
          <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
            <span className="text-xs">Loading seed inboxes…</span>
          </div>
        ) : seeds.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <Inbox className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-700">No external seed inboxes configured yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add real external test inboxes (such as your own Gmail, Outlook, or Yahoo accounts) to start warming your sending
              domains with genuine cross-provider dialogue.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsAddModalOpen(true)}
              className="mt-2 bg-[#0A041A] text-white text-xs"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Add First Seed Account
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {seeds.map((s) => {
              const providerColor =
                s.provider === 'Gmail'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : s.provider === 'Outlook'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : s.provider === 'Yahoo'
                  ? 'bg-purple-50 text-purple-700 border-purple-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'

              return (
                <div
                  key={s.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${providerColor} shrink-0`}
                    >
                      {s.provider}
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                        <span>{s.email}</span>
                        {!s.active && (
                          <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-medium">
                            Paused
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-3 mt-0.5">
                        <span className="font-mono">{s.imapHost}:{s.imapPort}</span>
                        <span>•</span>
                        {s.hasPassword ? (
                          <span className="text-success-strong flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>IMAP Credentials Set</span>
                          </span>
                        ) : (
                          <span className="text-warning-strong flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            <span>Missing Password</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(s)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                      title={s.active ? 'Pause seed inbox' : 'Activate seed inbox'}
                    >
                      {s.active ? (
                        <ToggleRight className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id, s.email)}
                      className="p-1.5 text-slate-400 hover:text-danger-strong rounded-lg hover:bg-rose-50 transition-colors"
                      title="Remove seed inbox"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Add Seed Modal */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="sm:max-w-md p-6 bg-white rounded-2xl shadow-xl border border-slate-200">
          <DialogHeader className="pb-3 border-b border-slate-100">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>Add External Seed Inbox</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Connect a real external inbox for warmup dialogue and deliverability placement scanning.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 pt-3">
            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Email Address</label>
              <Input
                type="email"
                required
                placeholder="e.g. testing.accounts@gmail.com"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl h-10 px-3 text-slate-800 focus:outline-none focus:border-blue-500"
              >
                {Object.keys(PROVIDER_PRESETS).map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_PRESETS[p].name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">IMAP Server Host</label>
                <Input
                  type="text"
                  required
                  placeholder="imap.gmail.com"
                  value={imapHost}
                  onChange={(e) => setImapHost(e.target.value)}
                  className="h-10 text-xs font-mono rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Port</label>
                <Input
                  type="number"
                  required
                  placeholder="993"
                  value={imapPort}
                  onChange={(e) => setImapPort(Number(e.target.value))}
                  className="h-10 text-xs font-mono rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>App Password / Password</span>
                <span className="text-[10px] text-slate-400">Stored securely server-side</span>
              </label>
              <Input
                type="password"
                placeholder="16-character App Password or password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-10 text-xs rounded-xl"
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {PROVIDER_PRESETS[provider]?.tip || 'Enter the IMAP credentials for this mailbox.'}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddModalOpen(false)}
                disabled={isSubmitting}
                className="h-9 px-3 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                className="h-9 px-4 text-xs bg-[#0A041A] hover:bg-[#1E1238] text-white"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span>Save Seed Inbox</span>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
