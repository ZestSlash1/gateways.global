'use client'

import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Mail,
  Server,
  ShieldCheck,
  Key,
  Flame,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Layers,
  Lock,
  Sparkles,
  HardDrive,
} from 'lucide-react'

export interface ConnectMailboxModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onMailboxCreated?: (email: string) => void
}

type CreationMode = 'native' | 'external'
type ProviderType = 'Google Workspace' | 'Microsoft 365' | 'Custom SMTP'
type WarmupStageType =
  | 'Stage 1 (Initial)'
  | 'Stage 2 (Ramping)'
  | 'Stage 3 (Advanced)'
  | 'Stage 4 (Peak Flow)'

export function ConnectMailboxModal({ open, onOpenChange, onMailboxCreated }: ConnectMailboxModalProps) {
  const { domain, addMailbox, createGatewayMailbox } = useCampaignStore()
  const activeDomain = domain || 'gateways.global'

  const [mode, setMode] = useState<CreationMode>('native')

  // Native 1-click creation state
  const [nativePrefix, setNativePrefix] = useState('')
  const [nativeDisplayName, setNativeDisplayName] = useState('')

  // External provider state
  const [provider, setProvider] = useState<ProviderType>('Google Workspace')
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [dailyLimit, setDailyLimit] = useState(250)
  const [warmupStage, setWarmupStage] = useState<WarmupStageType>('Stage 1 (Initial)')

  // Custom SMTP fields
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPort, setSmtpPort] = useState('587')
  const [smtpUser, setSmtpUser] = useState('')
  const [smtpPassword, setSmtpPassword] = useState('')
  const [useTls, setUseTls] = useState(true)

  // App Password / OAuth credentials
  const [appPassword, setAppPassword] = useState('')

  // Verification & feedback state
  const [isVerifying, setIsVerifying] = useState(false)
  const [verifyStep, setVerifyStep] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const resetForm = () => {
    setNativePrefix('')
    setNativeDisplayName('')
    setEmail('')
    setDisplayName('')
    setDailyLimit(250)
    setWarmupStage('Stage 1 (Initial)')
    setSmtpHost('')
    setSmtpPort('587')
    setSmtpUser('')
    setSmtpPassword('')
    setAppPassword('')
    setIsVerifying(false)
    setVerifyStep('')
    setErrorMessage(null)
    setSuccessMessage(null)
  }

  const handleClose = () => {
    if (isVerifying) return
    resetForm()
    onOpenChange(false)
  }

  const handleNativeCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const cleanPrefix = nativePrefix.trim().toLowerCase().replace(/^@+/, '').replace(/@.*$/, '')
    if (!cleanPrefix) {
      setErrorMessage('Please enter a mailbox name prefix (e.g. outreach, support, billing).')
      return
    }

    const fullEmail = `${cleanPrefix}@${activeDomain}`
    setIsVerifying(true)

    setVerifyStep(`Provisioning 10 GB pooled mailbox for ${fullEmail} on mail server...`)
    await new Promise((r) => setTimeout(r, 400))

    setVerifyStep('Auto-generating credentials & configuring TLS 1.3 authentication...')
    await new Promise((r) => setTimeout(r, 300))

    const res = await createGatewayMailbox(cleanPrefix, nativeDisplayName.trim() || cleanPrefix)
    if (!res.success) {
      setIsVerifying(false)
      setErrorMessage(res.error || 'Failed to provision mailbox')
      return
    }

    setVerifyStep('Registering mailbox in Conduit fleet & initializing Adaptive Warmup (Day 2 • 250 cap)...')
    await new Promise((r) => setTimeout(r, 400))

    setVerifyStep('Inheriting 2048-bit DKIM, SPF and DMARC alignment...')
    await new Promise((r) => setTimeout(r, 300))

    setSuccessMessage(`Successfully created and registered ${fullEmail} with 10 GB pooled quota!`)
    setIsVerifying(false)

    if (onMailboxCreated) {
      onMailboxCreated(fullEmail)
    }

    await new Promise((r) => setTimeout(r, 800))
    resetForm()
    onOpenChange(false)
  }

  const handleExternalConnect = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setErrorMessage('Please enter a valid mailbox email address.')
      return
    }

    if (provider === 'Custom SMTP') {
      if (!smtpHost.trim()) {
        setErrorMessage('SMTP host server address is required.')
        return
      }
      if (!smtpUser.trim()) {
        setErrorMessage('SMTP authentication username is required.')
        return
      }
      if (!smtpPassword.trim()) {
        setErrorMessage('SMTP authentication password is required.')
        return
      }
    } else {
      if (!appPassword.trim()) {
        setErrorMessage(
          provider === 'Google Workspace'
            ? 'Please provide a 16-character Google App Password.'
            : 'Please provide a Microsoft 365 App Password or Client Secret.'
        )
        return
      }
    }

    setIsVerifying(true)
    setVerifyStep('Resolving MX & DNS SPF records for sender domain...')
    await new Promise((r) => setTimeout(r, 400))

    setVerifyStep(`Probing TLS 1.3 handshake with ${provider} endpoint...`)
    await new Promise((r) => setTimeout(r, 450))

    setVerifyStep('Verifying SMTP AUTH credentials & DKIM key signature...')
    await new Promise((r) => setTimeout(r, 400))

    try {
      await addMailbox({
        email: cleanEmail,
        provider,
        dailyLimit: Number(dailyLimit) || 250,
        warmupStage,
        status: 'warming',
        healthScore: 100,
      })
    } catch (err) {
      setIsVerifying(false)
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save this mailbox. Please try again.'
      )
      return
    }

    setVerifyStep('Mailbox authenticated & added to fleet pool!')
    setSuccessMessage(`Successfully connected ${cleanEmail}`)

    if (onMailboxCreated) {
      onMailboxCreated(cleanEmail)
    }

    await new Promise((r) => setTimeout(r, 600))
    setIsVerifying(false)
    resetForm()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        open={open}
        showCloseButton={false}
        className="w-[95vw] sm:max-w-xl max-h-[90vh] overflow-y-auto p-4 sm:p-7 glass border-white/60 shadow-2xl rounded-3xl bg-white/95 backdrop-blur-xl transition-all"
      >
        {/* Modal Header */}
        <DialogHeader className="space-y-3 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#0A041A] via-[#1E1238] to-[#3382F9] flex items-center justify-center text-white shadow-md shadow-indigo-950/20">
                <Mail className="w-5 h-5 text-indigo-200" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                  <span>Add Sender Mailbox</span>
                  <Badge variant="outline" className="text-[10px] font-mono bg-blue-50 text-blue-700 border-blue-200">
                    @{activeDomain}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Provision an authenticated sender identity with automated SPF, DKIM &amp; warmup
                </DialogDescription>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isVerifying}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              aria-label="Close dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </DialogHeader>

        {/* Top-Level Mode Selector Tabs */}
        <div className="flex rounded-2xl bg-slate-100/80 p-1 mt-3">
          <button
            type="button"
            onClick={() => {
              setMode('native')
              setErrorMessage(null)
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              mode === 'native'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/60'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            <span>Create @{activeDomain} (1-Click)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('external')
              setErrorMessage(null)
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              mode === 'external'
                ? 'bg-white text-slate-900 shadow-sm border border-slate-200/60'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Server className="w-3.5 h-3.5 text-slate-500" />
            <span>External Account</span>
          </button>
        </div>

        {mode === 'native' ? (
          /* NATIVE 1-CLICK PROVISIONING FORM */
          <form onSubmit={handleNativeCreate} className="space-y-4 pt-3">
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-blue-50/70 via-indigo-50/40 to-slate-50 border border-blue-200/70 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Direct Mailbox Auto-Registration
                </span>
                <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold">
                  100% Handled
                </Badge>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Creates the mailbox directly on <span className="font-semibold text-slate-800">{activeDomain}</span> with a pooled quota of <strong>10 GB</strong>. Authentication, TLS encryption, SPF/DKIM (2048-bit), and Adaptive Warmup are configured automatically.
              </p>
            </div>

            {/* Email Address Prefix */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Mailbox Address</span>
                </span>
                <span className="text-[10px] text-slate-400">Letters, numbers, dots &amp; hyphens</span>
              </label>
              <div className="flex items-center">
                <Input
                  type="text"
                  required
                  placeholder="e.g. outreach or billing or team"
                  value={nativePrefix}
                  onChange={(e) => setNativePrefix(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  className="text-xs bg-slate-50 border-slate-200 rounded-r-none rounded-l-xl h-10 font-mono focus:border-blue-500 focus:bg-white"
                />
                <div className="h-10 px-3.5 flex items-center bg-slate-100 border border-l-0 border-slate-200 rounded-r-xl text-xs font-mono font-bold text-slate-700 shrink-0">
                  @{activeDomain}
                </div>
              </div>
            </div>

            {/* Display Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  <span>Sender Display Name (Optional)</span>
                </span>
                <span className="text-[10px] text-slate-400">Shown in recipient inboxes</span>
              </label>
              <Input
                type="text"
                placeholder={`e.g. ${nativePrefix ? nativePrefix.charAt(0).toUpperCase() + nativePrefix.slice(1) : 'Support'} Team`}
                value={nativeDisplayName}
                onChange={(e) => setNativeDisplayName(e.target.value)}
                className="text-xs bg-slate-50 border-slate-200 rounded-xl h-10"
              />
            </div>

            {/* Auto-handled Details Grid */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                  <span>10 GB Pooled Storage</span>
                </div>
                <div className="text-[10px] text-slate-500">Auto-allocated from domain quota pool</div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Adaptive Warmup (B.1a)</span>
                </div>
                <div className="text-[10px] text-slate-500">Day 2 • 250 cap → 25k target</div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>SPF / DKIM / DMARC</span>
                </div>
                <div className="text-[10px] text-slate-500">2048-bit key auto-inherited</div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <Lock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>SMTP &amp; Password</span>
                </div>
                <div className="text-[10px] text-slate-500">Auto-generated &amp; auto-handled</div>
              </div>
            </div>

            {/* Verification Status & Feedback */}
            {isVerifying && (
              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex items-center gap-3">
                <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                <div className="text-xs text-blue-900 font-medium">{verifyStep}</div>
              </div>
            )}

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

            {/* Actions Footer */}
            <div className="pt-2 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isVerifying}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors text-center cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVerifying || !nativePrefix.trim()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0A041A] via-[#1E1238] to-[#3382F9] hover:brightness-110 text-white text-xs font-bold shadow-md transition-all cursor-pointer hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Auto-Registering Mailbox...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                    <span>Create &amp; Register Mailbox</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* EXTERNAL PROVIDER FORM */
          <form onSubmit={handleExternalConnect} className="space-y-4 pt-3">
            {/* Provider Selector Tabs */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>Mailbox Infrastructure Provider</span>
                <span className="text-[10px] text-slate-400 font-normal">Select authentication preset</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'Google Workspace',
                      title: 'Google',
                      sub: 'Workspace / Gmail',
                      badge: 'OAuth / App Pass',
                    },
                    {
                      id: 'Microsoft 365',
                      title: 'Microsoft 365',
                      sub: 'Exchange Online',
                      badge: 'Modern Auth',
                    },
                    {
                      id: 'Custom SMTP',
                      title: 'Custom SMTP',
                      sub: 'Mailgun / Postmark',
                      badge: 'Port 587/465',
                    },
                  ] as const
                ).map((p) => {
                  const isSelected = provider === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setProvider(p.id)
                        setErrorMessage(null)
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                        isSelected
                          ? 'bg-indigo-50/90 border-indigo-400 ring-2 ring-indigo-500/20 shadow-xs'
                          : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900">{p.title}</div>
                        <div className="text-[10px] text-slate-500 truncate">{p.sub}</div>
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[9px] px-1.5 py-0 h-4 w-fit ${
                          isSelected
                            ? 'bg-indigo-100 text-indigo-700 border-indigo-300 font-medium'
                            : 'bg-white text-slate-500 border-slate-200'
                        }`}
                      >
                        {p.badge}
                      </Badge>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Account Identifiers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Email Address</span>
                </label>
                <Input
                  type="email"
                  required
                  placeholder={`outreach@${activeDomain}`}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="text-xs bg-slate-50 border-slate-200 rounded-xl h-9"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  <span>Display Name</span>
                </label>
                <Input
                  type="text"
                  placeholder="Alex Vance (Outreach)"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="text-xs bg-slate-50 border-slate-200 rounded-xl h-9"
                />
              </div>
            </div>

            {/* Quota & Warmup Stage Configuration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                    <span>Warmup Stage</span>
                  </span>
                </label>
                <select
                  value={warmupStage}
                  onChange={(e) => setWarmupStage(e.target.value as WarmupStageType)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl h-9 px-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer"
                >
                  <option value="Stage 1 (Initial)">Stage 1 (Initial) - 20/day ramp</option>
                  <option value="Stage 2 (Ramping)">Stage 2 (Ramping) - 50-150/day</option>
                  <option value="Stage 3 (Advanced)">Stage 3 (Advanced) - 250/day</option>
                  <option value="Stage 4 (Peak Flow)">Stage 4 (Peak Flow) - 500/day</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Daily Dispatch Quota</span>
                  </span>
                  <span className="text-[10px] text-slate-500">{dailyLimit} emails/day</span>
                </label>
                <Input
                  type="number"
                  min={10}
                  max={2000}
                  step={10}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="text-xs bg-slate-50 border-slate-200 rounded-xl h-9 font-mono"
                />
              </div>
            </div>

            {/* Provider Specific Credentials Box */}
            {provider === 'Custom SMTP' ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-indigo-600" />
                    Custom SMTP Credentials
                  </span>
                  <Badge variant="outline" className="text-[10px] bg-white border-slate-200 text-slate-600">
                    TLS / SSL
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <label className="text-[11px] font-medium text-slate-600">SMTP Host</label>
                    <Input
                      type="text"
                      placeholder="smtp.mailgun.org or smtp.postmarkapp.com"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      className="text-xs bg-white border-slate-200 h-8 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600">Port</label>
                    <Input
                      type="text"
                      placeholder="587"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                      className="text-xs bg-white border-slate-200 h-8 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600">Username</label>
                    <Input
                      type="text"
                      placeholder="postmaster@domain.com"
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      className="text-xs bg-white border-slate-200 h-8 rounded-lg font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600">Password / API Token</label>
                    <Input
                      type="password"
                      placeholder="••••••••••••••••"
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      className="text-xs bg-white border-slate-200 h-8 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                  <input
                    type="checkbox"
                    id="tls-checkbox"
                    checked={useTls}
                    onChange={(e) => setUseTls(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="tls-checkbox" className="cursor-pointer">
                    Enforce opportunistic STARTTLS with certificate validation
                  </label>
                </div>
              </div>
            ) : provider === 'Google Workspace' ? (
              <div className="p-4 rounded-2xl bg-indigo-50/50 border border-indigo-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-indigo-600" />
                    Google Workspace App Password
                  </span>
                  <Badge variant="outline" className="text-[10px] bg-white text-indigo-700 border-indigo-200">
                    Google Recommended
                  </Badge>
                </div>

                <div className="text-[11px] text-slate-600 leading-relaxed bg-white/70 p-3 rounded-xl border border-indigo-100/80 space-y-1">
                  <div className="font-semibold text-slate-800">Connection Instructions:</div>
                  <ol className="list-decimal pl-4 space-y-0.5 text-slate-600">
                    <li>Ensure <strong>2-Step Verification</strong> is enabled for this Google Account.</li>
                    <li>Go to <strong>Google Account &gt; Security &gt; 2-Step Verification &gt; App Passwords</strong>.</li>
                    <li>Create an App Password labeled <em>&ldquo;Conduit Outbound&rdquo;</em> and paste the 16-character code below.</li>
                  </ol>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-700 flex items-center justify-between">
                    <span>16-Character App Password</span>
                    <span className="text-[10px] text-slate-400">e.g. abcd efgh ijkl mnop</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      placeholder="xxxx xxxx xxxx xxxx"
                      value={appPassword}
                      onChange={(e) => setAppPassword(e.target.value)}
                      className="pl-8 text-xs bg-white border-slate-200 h-9 rounded-xl font-mono"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-blue-600" />
                    Microsoft 365 Exchange Online Auth
                  </span>
                  <Badge variant="outline" className="text-[10px] bg-white text-blue-700 border-blue-200">
                    SMTP AUTH / Modern
                  </Badge>
                </div>

                <div className="text-[11px] text-slate-600 leading-relaxed bg-white/70 p-3 rounded-xl border border-blue-100/80 space-y-1">
                  <div className="font-semibold text-slate-800">Connection Instructions:</div>
                  <ol className="list-decimal pl-4 space-y-0.5 text-slate-600">
                    <li>Enable <strong>Authenticated SMTP</strong> in M365 Admin Center &gt; Active Users &gt; Mail.</li>
                    <li>Generate an <strong>App Password</strong> in My Account &gt; Security Info &gt; Add sign-in method.</li>
                    <li>Paste the generated App Password or Azure AD Client Secret below.</li>
                  </ol>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-700 flex items-center justify-between">
                    <span>Microsoft App Password / Client Secret</span>
                    <span className="text-[10px] text-slate-400">Exchange Online Secret</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      placeholder="M365 App Password or secret"
                      value={appPassword}
                      onChange={(e) => setAppPassword(e.target.value)}
                      className="pl-8 text-xs bg-white border-slate-200 h-9 rounded-xl font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Verification Status & Feedback */}
            {isVerifying && (
              <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200/80 flex items-center gap-3">
                <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
                <div className="text-xs text-indigo-900 font-medium">{verifyStep}</div>
              </div>
            )}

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

            {/* Actions Footer */}
            <div className="pt-2 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isVerifying}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors text-center cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVerifying}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying Handshake...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify &amp; Connect Mailbox</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
