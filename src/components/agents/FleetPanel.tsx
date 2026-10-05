'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Users,
  Zap,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Search,
  Sliders,
  Send,
  Mail,
  ShieldCheck,
  Target,
  Rocket,
  Play,
  X,
  Loader2,
  Brain,
  Sparkles,
} from 'lucide-react'
import { MissionDrawer } from './MissionDrawer'

export interface FleetAgentItem {
  id: string
  dotId: string
  mailboxId: string
  email: string
  domain?: string
  displayName: string
  title?: string
  signatureHtml?: string
  isActive: boolean
  sentToday: number
  dailyLimit: number
  warmupStage?: string
}

export interface PacingMetrics {
  emailsPerDotPerDay: number
  emailsPerDotPerHour: number
  averageIntervalSeconds: number
  minDelaySeconds: number
  maxDelaySeconds: number
  maxPerHour: number
}

export interface FleetStats {
  totalAgents: number
  activeAgents: number
  sentToday: number
  targetDailyVolume: number
  dailyCapacity: number
}

interface FleetApiResponse {
  ok: boolean
  agents: FleetAgentItem[]
  pacing: PacingMetrics
  stats: FleetStats
  error?: string
}

export function FleetPanel({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<FleetApiResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'active' | 'paused'>('all')

  // Mission drawer and state per Dot
  const [missionsByDot, setMissionsByDot] = useState<Record<string, any>>({})
  const [selectedAgentForMission, setSelectedAgentForMission] = useState<FleetAgentItem | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Hit Go (Bulk Fleet Launch) Modal state
  const [isHitGoModalOpen, setIsHitGoModalOpen] = useState(false)
  const [isLaunchingFleet, setIsLaunchingFleet] = useState(false)
  const [hitGoSubject, setHitGoSubject] = useState('Strategic Partnership Inquiry')
  const [hitGoQuotaPerDot, setHitGoQuotaPerDot] = useState(200)
  const [hitGoError, setHitGoError] = useState<string | null>(null)
  const [hitGoSuccess, setHitGoSuccess] = useState<string | null>(null)


  const fetchFleet = async () => {
    try {
      setLoading(true)
      const [res, missionsRes] = await Promise.all([
        fetch('/api/fleet', { cache: 'no-store' }),
        fetch('/api/fleet/missions', { cache: 'no-store' }).catch(() => null),
      ])

      const json: FleetApiResponse = await res.json()
      if (json.ok) {
        setData(json)
        setError(null)
      } else {
        setError(json.error || 'Failed to load fleet')
      }

      if (missionsRes && missionsRes.ok) {
        const missionsJson = await missionsRes.json()
        if (missionsJson.ok && Array.isArray(missionsJson.missions)) {
          const map: Record<string, any> = {}
          for (const m of missionsJson.missions) {
            // Keep most recent active or draft mission per dot_id
            if (!map[m.dot_id] || m.status === 'running' || m.status === 'auditing') {
              map[m.dot_id] = m
            }
          }
          setMissionsByDot(map)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }


  useEffect(() => {
    fetchFleet()
  }, [])

  const handleSync = async () => {
    if (!canEdit) return
    setSyncing(true)
    try {
      const res = await fetch('/api/fleet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultTitle: 'Business Development Representative' }),
      })
      const json = await res.json()
      if (json.ok) {
        await fetchFleet()
      } else {
        alert(json.error || 'Sync failed')
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncing(false)
    }
  }

  const handleHitGoLaunch = async () => {
    if (!canEdit) return
    setIsLaunchingFleet(true)
    setHitGoError(null)
    setHitGoSuccess(null)

    try {
      const res = await fetch('/api/fleet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hit-go',
          subject: hitGoSubject,
          targetQuotaPerDot: hitGoQuotaPerDot,
        }),
      })

      const json = await res.json()
      if (json.ok) {
        setHitGoSuccess(json.message || `Successfully launched ${json.launchedCount} Dots!`)
        await fetchFleet()
        setTimeout(() => {
          setIsHitGoModalOpen(false)
          setHitGoSuccess(null)
        }, 1500)
      } else {
        setHitGoError(json.error || 'Failed to dispatch fleet.')
      }
    } catch (err) {
      setHitGoError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsLaunchingFleet(false)
    }
  }

  const handleToggle = async (agent: FleetAgentItem) => {
    if (!canEdit) return
    const newStatus = !agent.isActive

    // Optimistic update
    setData((prev) => {
      if (!prev) return prev
      const updated = prev.agents.map((a) => (a.id === agent.id ? { ...a, isActive: newStatus } : a))
      const activeCount = updated.filter((a) => a.isActive).length
      return {
        ...prev,
        agents: updated,
        stats: {
          ...prev.stats,
          activeAgents: activeCount,
          dailyCapacity: activeCount * 20,
        },
      }
    })

    try {
      const res = await fetch(`/api/fleet/${agent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: newStatus }),
      })
      if (!res.ok) {
        await fetchFleet()
      }
    } catch {
      await fetchFleet()
    }
  }

  const filteredAgents = useMemo(() => {
    if (!data?.agents) return []
    return data.agents.filter((a) => {
      if (filter === 'active' && !a.isActive) return false
      if (filter === 'paused' && a.isActive) return false
      if (!search.trim()) return true
      const q = search.toLowerCase()
      return a.displayName.toLowerCase().includes(q) || a.email.toLowerCase().includes(q)
    })
  }, [data?.agents, filter, search])

  const stats = data?.stats
  const pacing = data?.pacing

  const runningMissionsCount = useMemo(() => {
    if (!data?.agents) return 0
    return data.agents.filter((a) => missionsByDot[a.dotId]?.status === 'running').length
  }, [data?.agents, missionsByDot])

  return (
    <div className="space-y-6">
      {/* Top Header / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            50 Dot Autonomous Outreach Fleet
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            50 dedicated Dot Personas with Mailcow mailboxes deliver 10,000 emails/day with reputation protection.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canEdit && (
            <button
              onClick={() => setIsHitGoModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow-md transition"
            >
              <Rocket className="h-3.5 w-3.5" />
              Hit Go (Launch All Fleet)
            </button>
          )}
          {canEdit && (
            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shadow-xs transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Auto-Link Mailboxes'}
            </button>
          )}
          <button
            onClick={fetchFleet}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <Card className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Dot Personas</span>
            <Users className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            {stats?.activeAgents ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1.5">/ {stats?.totalAgents ?? 0} total</span>
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 pt-1">
            <CheckCircle2 className="h-3 w-3" /> 1 Dot : 1 Mailbox paired
          </div>
        </Card>

        {/* PROMINENT RUNNING MISSIONS KPI */}
        <Card className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/80 bg-indigo-50/40 dark:bg-slate-900 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-indigo-950 dark:text-indigo-300">
            <span className="font-semibold">Running Missions</span>
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white flex items-baseline gap-2">
            {runningMissionsCount}
            <span className="text-xs font-normal text-slate-400">/ {stats?.activeAgents ?? 0} Dots</span>
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium pt-1 flex items-center gap-1">
            <Target className="h-3 w-3" />
            {runningMissionsCount > 0 ? `${runningMissionsCount} active mission sprint${runningMissionsCount === 1 ? '' : 's'}` : 'All Dots ready on standby'}
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Fleet Daily Capacity</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            {stats?.dailyCapacity ?? 10000}
            <span className="text-xs font-normal text-slate-400 ml-1.5">emails/day</span>
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium pt-1">
            Target: <b>{stats?.targetDailyVolume ?? 10000}</b>/day (50 × 200)
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Dispatched Today</span>
            <Send className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            {stats?.sentToday ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1.5">/ {stats?.targetDailyVolume ?? 10000}</span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-2">
            <div
              className="bg-emerald-500 h-1.5 rounded-full transition-all"
              style={{
                width: `${Math.min(100, Math.round(((stats?.sentToday ?? 0) / (stats?.targetDailyVolume || 10000)) * 100))}%`,
              }}
            />
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Paced Spread</span>
            <Sliders className="h-4 w-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white">
            ~{Math.round((pacing?.averageIntervalSeconds ?? 1800) / 60)}m
            <span className="text-xs font-normal text-slate-400 ml-1.5">interval</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            {pacing?.emailsPerDotPerHour ?? 1} email/Dot/hr
          </div>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search Dot name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          {(['all', 'active', 'paused'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                filter === mode
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Agents Table & Mobile Cards */}
      <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden mb-16">
        {/* Desktop Table View (>= 768px) with FULL RESPONSIVE OVERFLOW AND NO CLIPPING */}
        <div className="hidden md:block overflow-x-auto w-full pb-6">
          <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300 min-w-[1080px]">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3.5 min-w-[180px] whitespace-nowrap">Dot Persona</th>
                <th className="px-4 py-3.5 min-w-[220px] whitespace-nowrap">Assigned Mailbox</th>
                <th className="px-4 py-3.5 min-w-[210px] whitespace-nowrap">Active Mission</th>
                <th className="px-4 py-3.5 min-w-[170px] whitespace-nowrap">Warmup & Cap</th>
                <th className="px-4 py-3.5 min-w-[150px] whitespace-nowrap">Today's Sends</th>
                <th className="px-4 py-3.5 min-w-[120px] whitespace-nowrap">Pulse Status</th>
                {canEdit && <th className="px-6 py-3.5 min-w-[200px] whitespace-nowrap text-right pr-6">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredAgents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    {loading ? 'Loading fleet...' : 'No Dots found matching criteria.'}
                  </td>
                </tr>
              ) : (
                filteredAgents.map((agent) => {
                  const todayPct = Math.min(100, Math.round((agent.sentToday / Math.max(1, agent.dailyLimit)) * 100))
                  const warmupPct = Math.min(100, Math.round((agent.dailyLimit / 150) * 100))
                  const barColor = todayPct >= 95 ? 'bg-rose-500' : todayPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                  const mission = missionsByDot[agent.dotId]
                  const isRunningMission = mission?.status === 'running'

                  return (
                    <tr
                      key={agent.id}
                      className={`transition ${
                        isRunningMission
                          ? 'bg-indigo-950/20 hover:bg-indigo-950/30 dark:bg-indigo-950/30 dark:hover:bg-indigo-950/40'
                          : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[180px]">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{agent.displayName}</span>
                          {isRunningMission && (
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" title="Executing active mission" />
                          )}
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/60" title="Continuous Prompt Optimization: Learns from replies and sentiment">
                            <Brain className="h-2.5 w-2.5 text-indigo-500" />
                            Auto-learning
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">{agent.title || 'Outreach Specialist'}</div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap min-w-[220px]">
                        <div className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{agent.email}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[210px]">
                        {(() => {
                          if (!mission) {
                            return (
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                                No mission
                              </span>
                            )
                          }
                          if (mission.status === 'running') {
                            const sentPct = Math.min(
                              100,
                              Math.round((mission.sent_count / Math.max(1, mission.target_lead_count)) * 100)
                            )
                            return (
                              <div>
                                <button
                                  onClick={() => {
                                    setSelectedAgentForMission(agent)
                                    setDrawerOpen(true)
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-950/80 text-indigo-300 border border-indigo-700 hover:bg-indigo-900 transition cursor-pointer"
                                  title="Click to view or edit this mission"
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                  {mission.title}
                                </button>
                                <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5">
                                  <span>{mission.sent_count}/{mission.target_lead_count} sent ({sentPct}%)</span>
                                  <div className="w-12 bg-slate-800 rounded-full h-1 overflow-hidden">
                                    <div className="bg-indigo-400 h-1 rounded-full" style={{ width: `${sentPct}%` }} />
                                  </div>
                                </div>
                              </div>
                            )
                          }
                          if (mission.status === 'auditing') {
                            return (
                              <div>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-950/80 text-amber-300 border border-amber-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                                  Auditing
                                </span>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {mission.sent_count}/{mission.target_lead_count} sent
                                </div>
                              </div>
                            )
                          }
                          return (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                              {mission.status}
                            </span>
                          )
                        })()}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[170px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{agent.warmupStage || 'Active'}</span>
                          <span className="text-slate-400 font-mono">{warmupPct}% of 150 cap</span>
                        </div>
                        <div className="w-28 bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-indigo-500 h-1.5 rounded-full"
                            style={{ width: `${warmupPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[150px]">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-900 dark:text-white font-mono">{agent.sentToday}</span>
                          <span className="text-slate-400 font-mono">/ {agent.dailyLimit}</span>
                        </div>
                        <div className="w-28 bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`${barColor} h-1.5 rounded-full transition-all`}
                            style={{ width: `${todayPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap min-w-[120px]">
                        {!agent.isActive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            Paused
                          </span>
                        ) : isRunningMission ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-950/70 text-emerald-300 border border-emerald-800">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                            </span>
                            Mission Active
                          </span>
                        ) : agent.sentToday > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-950/60 text-emerald-300 border border-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Sending
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-amber-950/60 text-amber-300 border border-amber-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                            Idle
                          </span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="px-6 py-3.5 whitespace-nowrap min-w-[200px] text-right pr-6">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setSelectedAgentForMission(agent)
                                setDrawerOpen(true)
                              }}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg text-white bg-indigo-600 hover:bg-indigo-700 flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                              title="Configure pitch, lead quota, and launch mission"
                            >
                              <Target className="h-3.5 w-3.5" />
                              Mission
                            </button>
                            <button
                              onClick={() => handleToggle(agent)}
                              className={`text-xs font-medium px-3 py-1.5 rounded-lg border cursor-pointer transition ${
                                agent.isActive
                                  ? 'text-amber-300 bg-amber-950/70 hover:bg-amber-900 border-amber-800/80'
                                  : 'text-emerald-300 bg-emerald-950/70 hover:bg-emerald-900 border-emerald-800/80'
                              }`}
                            >
                              {agent.isActive ? 'Pause' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards View (< 768px) with Full Dark Mode and Non-Clipped Styling */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredAgents.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              {loading ? 'Loading fleet...' : 'No Dots found matching criteria.'}
            </div>
          ) : (
            filteredAgents.map((agent) => {
              const todayPct = Math.min(100, Math.round((agent.sentToday / Math.max(1, agent.dailyLimit)) * 100))
              const warmupPct = Math.min(100, Math.round((agent.dailyLimit / 150) * 100))
              const barColor = todayPct >= 95 ? 'bg-rose-500' : todayPct >= 75 ? 'bg-amber-500' : 'bg-emerald-500'

              return (
                <div key={agent.id} className="p-4 space-y-3 bg-white dark:bg-slate-900">
                  {/* Top: Name, Title & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-900 dark:text-white text-sm">{agent.displayName}</span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/60">
                          <Brain className="h-2.5 w-2.5 text-indigo-500" />
                          Auto-learning
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">{agent.title || 'Outreach Specialist'}</div>
                    </div>
                    <div>
                      {!agent.isActive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                          Paused
                        </span>
                      ) : agent.sentToday > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                          </span>
                          Sending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          Idle
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Mailbox */}
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{agent.email}</span>
                  </div>

                  {/* Dual Progression: Warmup Stage & Today Sends */}
                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50/50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                        <span>Warmup</span>
                        <span>{warmupPct}%</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-1.5">
                        <div
                          className="bg-indigo-500 h-1.5 rounded-full"
                          style={{ width: `${warmupPct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 font-medium">{agent.warmupStage || 'Active'}</div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                        <span>Today</span>
                        <span>{agent.sentToday}/{agent.dailyLimit}</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-1.5">
                        <div
                          className={`${barColor} h-1.5 rounded-full`}
                          style={{ width: `${todayPct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {todayPct >= 95 ? 'Cap reached' : todayPct >= 75 ? 'Near limit' : 'Healthy pace'}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Active Mission Badge */}
                  {(() => {
                    const mission = missionsByDot[agent.dotId]
                    if (!mission) return null
                    return (
                      <div className="p-2 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800/60 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 truncate">
                          <Target className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{mission.title}</span>
                        </div>
                        <span className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 shrink-0 font-medium ml-2">
                          {mission.sent_count}/{mission.target_lead_count} sent
                        </span>
                      </div>
                    )
                  })()}

                  {/* Mobile Action Buttons */}
                  {canEdit && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => {
                          setSelectedAgentForMission(agent)
                          setDrawerOpen(true)
                        }}
                        className="flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer transition shadow-xs flex items-center justify-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                      >
                        <Target className="h-3.5 w-3.5" />
                        Configure Mission
                      </button>
                      <button
                        onClick={() => handleToggle(agent)}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer transition shadow-xs flex items-center justify-center gap-1.5 ${
                          agent.isActive
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                            : 'bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-500'
                        }`}
                      >
                        {agent.isActive ? 'Pause' : 'Activate'}
                      </button>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </Card>

      {/* Hit Go (Bulk Fleet Launch) Modal */}
      {isHitGoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Rocket className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Hit Go — Autonomous Fleet Launch
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Dispatch outreach sprints across all 50 active Dot personas simultaneously.
                  </p>
                </div>
              </div>
              <button
                onClick={() => !isLaunchingFleet && setIsHitGoModalOpen(false)}
                disabled={isLaunchingFleet}
                className="text-slate-400 hover:text-slate-200 p-1 rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-center text-xs">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Active Dots</span>
                <div className="text-base font-bold text-slate-900 dark:text-white">{stats?.activeAgents ?? 50}</div>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Daily Target</span>
                <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">10,000 / day</div>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Paced Delay</span>
                <div className="text-base font-bold text-indigo-600 dark:text-indigo-400">~180s ± 25%</div>
              </div>
            </div>

            {/* Form Fields */}
            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Fleet Outreach Campaign Title / Subject
                </label>
                <input
                  type="text"
                  value={hitGoSubject}
                  onChange={(e) => setHitGoSubject(e.target.value)}
                  placeholder="e.g. Strategic Partnership Inquiry"
                  disabled={isLaunchingFleet}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Lead Quota per Dot (Max 200/day per mailbox)
                  </label>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                    {hitGoQuotaPerDot * (stats?.activeAgents ?? 50)} total leads
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={20}
                    max={200}
                    step={10}
                    value={hitGoQuotaPerDot}
                    onChange={(e) => setHitGoQuotaPerDot(Number(e.target.value))}
                    disabled={isLaunchingFleet}
                    className="flex-1 accent-emerald-500 cursor-pointer"
                  />
                  <span className="font-mono text-xs px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white font-semibold">
                    {hitGoQuotaPerDot}
                  </span>
                </div>
              </div>
            </div>

            {/* Reputation Guardrail Notice */}
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Reputation Safeguards Engaged
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Leads are pulled from pre-verified pools. Emails are dispatched during local daytime hours with ~3-minute randomized jitter. Auto-pauses if bounce rate exceeds 2.0%.
              </p>
            </div>

            {/* Status Messages */}
            {hitGoError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400">
                {hitGoError}
              </div>
            )}
            {hitGoSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 dark:text-emerald-400">
                {hitGoSuccess}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setIsHitGoModalOpen(false)}
                disabled={isLaunchingFleet}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleHitGoLaunch}
                disabled={isLaunchingFleet}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-900/20"
              >
                {isLaunchingFleet ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Launching Fleet...
                  </>
                ) : (
                  <>
                    <Rocket className="h-3.5 w-3.5" />
                    Hit Go (Launch {stats?.activeAgents ?? 50} Dots)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Mission Configuration Drawer */}
      <MissionDrawer
        agent={selectedAgentForMission}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onMissionCreated={fetchFleet}
        canEdit={canEdit}
      />
    </div>
  )
}

