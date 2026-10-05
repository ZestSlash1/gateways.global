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

  return (
    <div className="space-y-6">
      {/* Top Header / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600" />
            100+ Dot Outreach Fleet
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Each Dot manages its own dedicated Mailcow mailbox to safely scale outreach to 1,000+ emails/day.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shadow-sm transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Auto-Link Mailboxes'}
            </button>
          )}
          <button
            onClick={fetchFleet}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Dot Personas</span>
            <Users className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {stats?.activeAgents ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1.5">/ {stats?.totalAgents ?? 0} total</span>
          </div>
          <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 pt-1">
            <CheckCircle2 className="h-3 w-3" /> 1 Dot : 1 Mailbox 100% paired
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Fleet Daily Capacity</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {stats?.dailyCapacity ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1.5">emails/day</span>
          </div>
          <div className="text-[11px] text-slate-500 pt-1">
            Target: <b>{stats?.targetDailyVolume ?? 1000}</b>/day under warmup caps
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Dispatched Today</span>
            <Send className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {stats?.sentToday ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1.5">/ {stats?.targetDailyVolume ?? 1000}</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2">
            <div
              className="bg-emerald-500 h-1.5 rounded-full transition-all"
              style={{
                width: `${Math.min(100, Math.round(((stats?.sentToday ?? 0) / (stats?.targetDailyVolume || 1000)) * 100))}%`,
              }}
            />
          </div>
        </Card>

        <Card className="p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Paced Day-Spread</span>
            <Sliders className="h-4 w-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            ~{Math.round((pacing?.averageIntervalSeconds ?? 1800) / 60)}m
            <span className="text-xs font-normal text-slate-400 ml-1.5">interval</span>
          </div>
          <div className="text-[11px] text-slate-500 pt-1">
            {pacing?.emailsPerDotPerHour ?? 1} email/Dot/hr (10 daylight hrs)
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
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          {(['all', 'active', 'paused'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition ${
                filter === mode
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Agents Table & Mobile Cards */}
      <Card className="rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Desktop Table View (>= 768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3">Dot Persona</th>
                <th className="px-4 py-3">Assigned Mailbox</th>
                <th className="px-4 py-3">Active Mission</th>
                <th className="px-4 py-3">Warmup & Cap</th>
                <th className="px-4 py-3">Today's Sends</th>
                <th className="px-4 py-3">Pulse Status</th>
                {canEdit && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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

                  return (
                    <tr key={agent.id} className="hover:bg-slate-50/50 transition">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{agent.displayName}</div>
                        <div className="text-[11px] text-slate-400">{agent.title || 'Outreach Specialist'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-700">
                        <div className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 text-slate-400" />
                          {agent.email}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          const mission = missionsByDot[agent.dotId]
                          if (!mission) {
                            return (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                                No mission
                              </span>
                            )
                          }
                          if (mission.status === 'running') {
                            return (
                              <div>
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-pulse" />
                                  {mission.title}
                                </span>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {mission.sent_count}/{mission.target_lead_count} leads
                                </div>
                              </div>
                            )
                          }
                          if (mission.status === 'auditing') {
                            return (
                              <div>
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  Auditing
                                </span>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {mission.sent_count}/{mission.target_lead_count} sent
                                </div>
                              </div>
                            )
                          }
                          return (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                              {mission.status}
                            </span>
                          )
                        })()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-medium text-slate-800">{agent.warmupStage || 'Active'}</span>
                          <span className="text-slate-400">{warmupPct}% of 150 cap</span>
                        </div>
                        <div className="w-28 bg-slate-100 rounded-full h-1.5">
                          <div
                            className="bg-indigo-500 h-1.5 rounded-full"
                            style={{ width: `${warmupPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-semibold text-slate-900">{agent.sentToday}</span>
                          <span className="text-slate-400">/ {agent.dailyLimit}</span>
                        </div>
                        <div className="w-28 bg-slate-100 rounded-full h-1.5">
                          <div
                            className={`${barColor} h-1.5 rounded-full transition-all`}
                            style={{ width: `${todayPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {!agent.isActive ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            Paused
                          </span>
                        ) : agent.sentToday > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                            </span>
                            Sending
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                            Idle
                          </span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedAgentForMission(agent)
                                setDrawerOpen(true)
                              }}
                              className="text-[11px] font-medium px-2 py-1 rounded-md text-indigo-700 bg-indigo-50 hover:bg-indigo-100 flex items-center gap-1 transition cursor-pointer"
                              title="Configure HTML pitch & lead mission"
                            >
                              <Target className="h-3 w-3" />
                              Mission
                            </button>
                            <button
                              onClick={() => handleToggle(agent)}
                              className={`text-[11px] font-medium px-2.5 py-1 rounded-md cursor-pointer transition ${
                                agent.isActive
                                  ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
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

        {/* Mobile Cards View (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100">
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
                <div key={agent.id} className="p-4 space-y-3">
                  {/* Top: Name, Title & Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 text-sm">{agent.displayName}</div>
                      <div className="text-[11px] text-slate-400">{agent.title || 'Outreach Specialist'}</div>
                    </div>
                    <div>
                      {!agent.isActive ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                          Paused
                        </span>
                      ) : agent.sentToday > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                          </span>
                          Sending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          Idle
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Mailbox */}
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{agent.email}</span>
                  </div>

                  {/* Dual Progression: Warmup Stage & Today Sends */}
                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50/50 p-2.5 rounded-xl border border-slate-100">
                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                        <span>Warmup</span>
                        <span>{warmupPct}%</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-1.5">
                        <div
                          className="bg-indigo-500 h-1.5 rounded-full"
                          style={{ width: `${warmupPct}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 font-medium">{agent.warmupStage || 'Active'}</div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                        <span>Today</span>
                        <span>{agent.sentToday}/{agent.dailyLimit}</span>
                      </div>
                      <div className="w-full bg-slate-200 rounded-full h-1.5">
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
                      <div className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-100 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 truncate">
                          <Target className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          <span className="font-semibold text-slate-800 truncate">{mission.title}</span>
                        </div>
                        <span className="text-[10px] font-mono text-indigo-700 shrink-0 font-medium ml-2">
                          {mission.sent_count}/{mission.target_lead_count} sent
                        </span>
                      </div>
                    )
                  })()}

                  {/* Mobile Action Buttons */}
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedAgentForMission(agent)
                          setDrawerOpen(true)
                        }}
                        className="flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer transition shadow-xs flex items-center justify-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                      >
                        <Target className="h-3.5 w-3.5" />
                        Configure Mission
                      </button>
                      <button
                        onClick={() => handleToggle(agent)}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer transition shadow-xs flex items-center justify-center gap-1.5 ${
                          agent.isActive
                            ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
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

