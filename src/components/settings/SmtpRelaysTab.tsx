'use client'

import React, { useState } from 'react'
import {
  useSettingsStore,
  type SmtpRelay,
  type SmtpProvider,
} from '@/lib/settings-store'
import { useModalA11y } from '@/components/ui/modal-trap'
import {
  Server,
  Plus,
  Zap,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Lock,
  Layers,
  CheckCircle2,
  XCircle,
  Activity,
  Sliders,
  Send,
} from 'lucide-react'

export function SmtpRelaysTab() {
  const {
    smtpRelays,
    updateSmtpRelay,
    addSmtpRelay,
    removeSmtpRelay,
    testSmtpRelay,
  } = useSettingsStore()

  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [testingId, setTestingId] = useState<string | null>(null)
  const modalRef = useModalA11y<HTMLDivElement>(isAddModalOpen, () => setIsAddModalOpen(false))

  // Form state
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [provider, setProvider] = useState<SmtpProvider>('Google Workspace')
  const [host, setHost] = useState('smtp.gmail.com')
  const [port, setPort] = useState(587)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [dailyCapacity, setDailyCapacity] = useState(250)
  const [warmupStage, setWarmupStage] = useState('Stage 1 (Initial)')

  const handleProviderChange = (newProvider: SmtpProvider) => {
    setProvider(newProvider)
    if (newProvider === 'Google Workspace') {
      setHost('smtp.gmail.com')
      setPort(587)
      setDailyCapacity(250)
    } else if (newProvider === 'Microsoft 365') {
      setHost('smtp.office365.com')
      setPort(587)
      setDailyCapacity(300)
    } else {
      setHost('')
      setPort(587)
      setDailyCapacity(100)
    }
  }

  const handleTestRelay = async (id: string) => {
    setTestingId(id)
    await testSmtpRelay(id)
    setTestingId(null)
  }

  const handleToggleActive = (id: string, current: boolean) => {
    updateSmtpRelay(id, { active: !current })
  }

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !email.trim()) return

    addSmtpRelay({
      name,
      email,
      provider,
      host,
      port: Number(port),
      username,
      dailyCapacity: Number(dailyCapacity),
      sentToday: 0,
      active: true,
      warmupStage,
      healthScore: 99.0,
      connectionStatus: 'connected',
    })

    // Reset
    setName('')
    setEmail('')
    setUsername('')
    setPassword('')
    setIsAddModalOpen(false)
  }

  // Calculate fleet stats
  const totalFleetCapacity = smtpRelays.reduce((sum, r) => sum + (r.active ? r.dailyCapacity : 0), 0)
  const totalSentToday = smtpRelays.reduce((sum, r) => sum + r.sentToday, 0)
  const activeCount = smtpRelays.filter((r) => r.active).length

  return (
    <div className="space-y-6">
      {/* Top Header & Fleet Capacity Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Server className="w-4 h-4 text-[#3382F9]" />
            <span>Mailbox Fleet & SMTP Relays</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Distributed sending pool across Google Workspace, M365, and high-throughput Haraka nodes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          className="px-3.5 py-1.5 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Connect New Relay</span>
        </button>
      </div>

      {/* Fleet Stats Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Active Fleet Nodes</span>
            <Layers className="w-4 h-4 text-[#3382F9]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            {activeCount} <span className="text-xs font-normal text-slate-400">/ {smtpRelays.length} configured</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Outbound dispatches rotate dynamically to protect IP scores.
          </p>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Daily Send Quota</span>
            <Zap className="w-4 h-4 text-[#F79009]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            {totalSentToday.toLocaleString()} <span className="text-xs font-normal text-slate-400">/ {totalFleetCapacity.toLocaleString()} max</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden mt-2">
            <div
              className="h-full bg-gradient-to-r from-[#3382F9] to-[#6DC786] rounded-full transition-all duration-500"
              style={{
                width: `${totalFleetCapacity > 0 ? Math.min(100, Math.round((totalSentToday / totalFleetCapacity) * 100)) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Fleet Deliverability Index</span>
            <ShieldCheck className="w-4 h-4 text-[#6DC786]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900">
            98.8% <span className="text-xs font-semibold text-emerald-600">Healthy</span>
          </div>
          <p className="text-[11px] text-slate-400">
            0 blacklisted IPs • All DKIM 2048-bit aligned.
          </p>
        </div>
      </div>

      {/* Relays Cards List */}
      <div className="space-y-3">
        {smtpRelays.map((relay) => {
          const isTesting = testingId === relay.id
          const pctCapacity = Math.min(100, Math.round((relay.sentToday / Math.max(1, relay.dailyCapacity)) * 100))

          return (
            <div
              key={relay.id}
              className={`bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-xs space-y-4 ${
                relay.active
                  ? 'border-slate-200/90'
                  : 'border-slate-200 bg-slate-50/50 opacity-75'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Left info */}
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      relay.provider === 'Google Workspace'
                        ? 'bg-[#EBF3FE] text-[#3382F9]'
                        : relay.provider === 'Microsoft 365'
                        ? 'bg-amber-50 text-[#F79009]'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Server className="w-5 h-5" />
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">{relay.name}</h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                        {relay.provider}
                      </span>
                      {relay.active ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Active
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          Paused
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono text-slate-500">
                      {relay.email} • {relay.host}:{relay.port}
                    </p>
                  </div>
                </div>

                {/* Right controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => handleTestRelay(relay.id)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin text-[#3382F9]' : ''}`} />
                    <span>Test Ping</span>
                    {relay.latencyMs && (
                      <span className="font-mono text-[10px] text-slate-400">
                        ({relay.latencyMs}ms)
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleActive(relay.id, relay.active)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      relay.active ? 'bg-[#3382F9]' : 'bg-slate-300'
                    }`}
                    role="switch"
                    aria-checked={relay.active}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        relay.active ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>

                  {smtpRelays.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSmtpRelay(relay.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                      title="Remove Relay"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Progress and Health Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                {/* Capacity Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Today&apos;s Quota:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {relay.sentToday} / {relay.dailyCapacity} ({pctCapacity}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pctCapacity > 90 ? 'bg-amber-500' : 'bg-[#3382F9]'
                      }`}
                      style={{ width: `${pctCapacity}%` }}
                    />
                  </div>
                </div>

                {/* Warmup Stage */}
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block">
                      Warmup Stage
                    </span>
                    <span className="font-semibold text-slate-800">{relay.warmupStage}</span>
                  </div>
                </div>

                {/* Health Score */}
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#6DC786] shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block">
                      Reputation Health
                    </span>
                    <span className="font-mono font-bold text-slate-900">{relay.healthScore}% Healthy</span>
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Connect New Relay Modal */}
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
            aria-labelledby="smtp-relay-modal-title"
            className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-6 max-w-lg w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#3382F9] flex items-center justify-center">
                  <Server className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="smtp-relay-modal-title" className="text-sm font-bold text-slate-900">Connect SMTP Relay / Mailbox</h3>
                  <p className="text-[11px] text-slate-500">Configure outbound SMTP credentials</p>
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

            <form onSubmit={handleAddSubmit} className="space-y-4">
              {/* Provider Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 block">Mailbox Provider</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['Google Workspace', 'Microsoft 365', 'Custom SMTP'] as SmtpProvider[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleProviderChange(p)}
                      className={`p-2.5 rounded-xl border text-xs font-semibold text-center transition-all cursor-pointer ${
                        provider === p
                          ? 'bg-[#0A041A] text-white border-[#0A041A] shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Relay Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sales Outreach Pool 1"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">From Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="rep@gateways.global"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">SMTP Host</label>
                  <input
                    type="text"
                    required
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Port</label>
                  <input
                    type="number"
                    required
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Username / Account</label>
                  <input
                    type="text"
                    placeholder="rep@gateways.global"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">App Password / API Key</label>
                  <input
                    type="password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Daily Limit (Warmup Cap)</label>
                  <input
                    type="number"
                    value={dailyCapacity}
                    onChange={(e) => setDailyCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Warmup Stage</label>
                  <select
                    value={warmupStage}
                    onChange={(e) => setWarmupStage(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9] bg-white"
                  >
                    <option value="Stage 1 (Initial)">Stage 1 (Initial - 50/day)</option>
                    <option value="Stage 2 (Ramping)">Stage 2 (Ramping - 150/day)</option>
                    <option value="Stage 3 (Advanced)">Stage 3 (Advanced - 250/day)</option>
                    <option value="Stage 4 (Peak Flow)">Stage 4 (Peak Flow - 500+/day)</option>
                  </select>
                </div>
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
                  Add Relay to Fleet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
