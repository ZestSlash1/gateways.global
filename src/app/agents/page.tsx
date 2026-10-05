'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ProposalQueue } from '@/components/agents/ProposalQueue'
import { DotsPanel } from '@/components/agents/DotsPanel'
import { DotChat } from '@/components/agents/DotChat'
import { AutomationsPanel } from '@/components/agents/AutomationsPanel'
import { WorkspacePanel } from '@/components/agents/WorkspacePanel'
import { FleetPanel } from '@/components/agents/FleetPanel'
import { RepliesPanel } from '@/components/agents/RepliesPanel'
import {
  agentsApi,
  describeModel,
  errorText,
  secondaryButton,
  useSessionRole,
  type AppState,
  type Automation,
  type ModelCatalog,
  type Workspace,
} from '@/components/agents/agents-api'
import { Bot, MessageSquare, Clock, ShieldCheck, Settings2, RefreshCw, AlertTriangle, Users, Inbox } from 'lucide-react'

const TABS = [
  { id: 'fleet', label: 'Fleet (100+)', icon: Users },
  { id: 'replies', label: 'Replies', icon: Inbox },
  { id: 'dots', label: 'Dots', icon: Bot },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'automations', label: 'Automations', icon: Clock },
  { id: 'approvals', label: 'Approvals', icon: ShieldCheck },
  { id: 'workspace', label: 'Workspace', icon: Settings2 },
] as const
type Tab = (typeof TABS)[number]['id']

export default function AgentsPage() {
  const role = useSessionRole()
  const canEdit = role === 'admin'
  const [tab, setTab] = useState<Tab>('dots')
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  const [dotModels, setDotModels] = useState<Record<string, string>>({})
  const [automations, setAutomations] = useState<Automation[]>([])
  const [appState, setAppState] = useState<AppState | null>(null)
  const [runningMissionsCount, setRunningMissionsCount] = useState(0)
  const [dotId, setDotId] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  // Called from event handlers; the effect below does the loading.
  const reload = useCallback(() => {
    setLoading(true)
    setRefreshKey((key) => key + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.allSettled([
      agentsApi<Workspace>('workspace'),
      agentsApi<ModelCatalog>('conduit/models'),
      agentsApi<Record<string, string>>('conduit/dot-models'),
      agentsApi<Automation[]>('conduit/automations'),
      agentsApi<AppState>('state'),
    ]).then(([ws, models, perDot, tasks, state]) => {
      if (cancelled) return
      if (ws.status === 'fulfilled') {
        setWorkspace(ws.value)
        setWorkspaceError(null)
        setDotId((current) =>
          current && ws.value.dots.some((dot) => dot.id === current) ? current : (ws.value.dots[0]?.id ?? '')
        )
      } else {
        setWorkspaceError(errorText(ws.reason))
      }
      if (models.status === 'fulfilled') setCatalog(models.value)
      if (perDot.status === 'fulfilled') setDotModels(perDot.value)
      if (tasks.status === 'fulfilled') setAutomations(tasks.value)
      if (state.status === 'fulfilled') setAppState(state.value)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  // Automations change on their own as they run; refresh while that tab is open.
  useEffect(() => {
    if (tab !== 'automations') return
    const timer = setInterval(() => {
      agentsApi<Automation[]>('conduit/automations').then(setAutomations).catch(() => {})
    }, 20_000)
    return () => clearInterval(timer)
  }, [tab])

  // Track running Dot missions to display live counter badge on Fleet tab
  useEffect(() => {
    let cancelled = false
    const loadFleetRunning = async () => {
      try {
        const res = await fetch('/api/fleet/missions', { cache: 'no-store' })
        if (!res.ok) return
        const json = await res.json()
        if (!cancelled && json.ok && Array.isArray(json.missions)) {
          const count = json.missions.filter((m: any) => m.status === 'running').length
          setRunningMissionsCount(count)
        }
      } catch {
        // silent fallback
      }
    }
    loadFleetRunning()
    const timer = setInterval(loadFleetRunning, 15_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [refreshKey])

  const missing = workspace?.setup.missing ?? []
  const paused = appState?.settings.paused ?? false
  const localSources = (catalog?.sources ?? []).filter((s) => s.name === 'omniroute' || s.name === 'bonsai')
  const localOffline = localSources.length > 0 && localSources.every((s) => !s.ok)
  const cloudAvailable = (catalog?.sources ?? []).some((s) => s.name === 'openai' && s.ok)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Agents</h1>
          <p className="text-xs text-slate-500 mt-1">
            OpenDots specialists working against Conduit. They read dashboard data and propose actions; operators approve every change.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {workspaceError ? (
            <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-200">OpenDots offline</Badge>
          ) : missing.length ? (
            <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">Setup required</Badge>
          ) : paused ? (
            <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">All Dots paused</Badge>
          ) : workspace ? (
            <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">OpenDots connected</Badge>
          ) : null}
          {role && (
            <Badge variant="outline" className="text-[10px] text-slate-500 border-slate-200">
              {canEdit ? 'Admin: can edit' : 'Read and run only'}
            </Badge>
          )}
          <button type="button" onClick={reload} className={secondaryButton}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {(workspaceError || missing.length > 0) && (
        <Card className="card-opaque p-4 rounded-2xl flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="text-xs text-slate-600">
            {workspaceError
              ? `Conduit could not reach OpenDots: ${workspaceError}`
              : `OpenDots is running but needs: ${missing.join(', ')}.`}{' '}
            See <span className="font-mono">docs/opendots.md</span>.
          </div>
        </Card>
      )}

      {localOffline && (
        <Card className={`card-opaque p-4 rounded-2xl flex items-start gap-3 border ${
          cloudAvailable
            ? 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20'
            : 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/20'
        }`}>
          <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${cloudAvailable ? 'text-amber-600' : 'text-rose-600'}`} />
          <div className={`text-xs ${cloudAvailable ? 'text-amber-900 dark:text-amber-200' : 'text-rose-900 dark:text-rose-200'}`}>
            {cloudAvailable ? (
              <span>
                <strong>Home PC is offline:</strong> OmniRoute and Bonsai are unreachable. OpenDots is operating on cloud fallback ({describeModel(catalog?.fallback || 'openai')}).
              </span>
            ) : (
              <span>
                <strong>Home PC is offline:</strong> OmniRoute and Bonsai are unreachable, and no cloud fallback is reachable. Dots cannot answer turns until the home gateway is online.
              </span>
            )}
          </div>
        </Card>
      )}

      <div role="tablist" aria-label="Agents sections" className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 -mb-px border-b-2 text-xs font-semibold cursor-pointer ${
              tab === id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
            {id === 'fleet' && runningMissionsCount > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {runningMissionsCount} running
              </span>
            )}
            {id === 'automations' && automations.some((task) => task.status === 'running') && (
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" aria-label="running" />
            )}
          </button>
        ))}
      </div>

      {tab === 'fleet' ? (
        <FleetPanel canEdit={canEdit} />
      ) : tab === 'replies' ? (
        <RepliesPanel canEdit={canEdit} />
      ) : tab === 'approvals' ? (
        <ProposalQueue />
      ) : !workspace ? (
        <Card className="card-opaque p-6 rounded-2xl text-xs text-slate-500">
          {workspaceError ? 'OpenDots is not reachable right now.' : 'Loading Dots…'}
        </Card>
      ) : tab === 'dots' ? (
        <DotsPanel
          workspace={workspace}
          catalog={catalog}
          dotModels={dotModels}
          automations={automations}
          canEdit={canEdit}
          onChanged={reload}
          onChat={(id) => {
            setDotId(id)
            setTab('chat')
          }}
        />
      ) : tab === 'chat' ? (
        workspace.dots.length === 0 ? (
          <Card className="card-opaque p-6 rounded-2xl text-xs text-slate-500">Create a Dot on the Dots tab first.</Card>
        ) : (
          <DotChat
            key={dotId}
            workspace={workspace}
            dotId={dotId}
            dotModels={dotModels}
            blocked={missing.length > 0 || paused}
            onDotChange={setDotId}
          />
        )
      ) : tab === 'automations' ? (
        <AutomationsPanel
          workspace={workspace}
          automations={automations}
          settings={appState?.settings ?? null}
          canEdit={canEdit}
          onChanged={reload}
        />
      ) : (
        <WorkspacePanel state={appState} canEdit={canEdit} onChanged={reload} />
      )}
    </div>
  )
}
