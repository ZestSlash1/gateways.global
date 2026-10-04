'use client'

import { useEffect, useState } from 'react'

/** Types and calls for /agents, all through Conduit's OpenDots proxy (src/lib/server/opendots-proxy.ts). */

export interface Dot {
  id: string
  name: string
  instructions: string
  spaceId: string
  spaceIds: string[]
  researchAllowed: boolean
  memoryAllowed: boolean
  createdAt?: number
}

export interface Space {
  id: string
  name: string
  description?: string
}

export interface Conversation {
  id: string
  dotId: string
  title: string
  createdAt: number
}

export interface Workspace {
  dots: Dot[]
  spaces: Space[]
  conversations: Conversation[]
  setup: { intelligence: boolean; model: boolean; missing: string[] }
}

export interface WorkspaceSettings {
  name: string
  paused: boolean
  researchAllowed: boolean
  memoryAllowed: boolean
}

export interface Memory {
  id: string
  text: string
  createdAt: number
}

export interface AppState {
  settings: WorkspaceSettings
  memories: Memory[]
}

export interface CatalogModel {
  ref: string
  source: string
  id: string
  contextLength?: number
  isPaid?: boolean
}

export interface ModelCatalog {
  primary: string | null
  fallback: string | null
  models: CatalogModel[]
  sources: { name: string; ok: boolean; count: number; error?: string }[]
}

export type TaskStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled'

export interface Automation {
  id: string
  prompt: string
  status: TaskStatus
  intervalSeconds: number | null
  nextRunAt: number | null
  createdAt: number
  updatedAt: number
  error: string | null
  threadId: string | null
  dotId: string | null
  title: string | null
}

export interface TaskRun {
  id: string
  status: string
  startedAt: number
  finishedAt: number | null
  result: { text: string } | null
  error: string | null
}

export interface TaskDetail {
  runs: TaskRun[]
  events: { id: number; text: string; createdAt: number }[]
}

export interface ComputerPermissions {
  enabled: boolean
  browser: boolean
  files: boolean
  shell: boolean
}

export interface ComputerStatus {
  configured: boolean
  state: 'not_configured' | 'stopped' | 'running' | 'unavailable'
  permissions: ComputerPermissions
  error?: string
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export async function agentsApi<T>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/agents/opendots/${path}`, {
    method,
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 403 && data.requiredRole === 'admin') {
      throw new Error('Only admins can change Dots, automations, and workspace settings.')
    }
    throw new Error(data.error || `HTTP ${res.status}`)
  }
  return data as T
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** Repeat choices for automations; null runs once. Upstream allows 60 s to one year. */
export const SCHEDULES: { label: string; seconds: number | null }[] = [
  { label: 'Run once', seconds: null },
  { label: 'Every hour', seconds: 3_600 },
  { label: 'Every 6 hours', seconds: 21_600 },
  { label: 'Every 12 hours', seconds: 43_200 },
  { label: 'Every day', seconds: 86_400 },
  { label: 'Every week', seconds: 604_800 },
]

export function describeSchedule(seconds: number | null): string {
  if (seconds === null) return 'Runs once'
  const preset = SCHEDULES.find((item) => item.seconds === seconds)
  if (preset) return preset.label
  if (seconds % 86_400 === 0) return `Every ${seconds / 86_400} days`
  if (seconds % 3_600 === 0) return `Every ${seconds / 3_600} hours`
  return `Every ${Math.round(seconds / 60)} minutes`
}

export function describeModel(ref: string | null | undefined): string {
  if (!ref) return 'Default model'
  const at = ref.indexOf('::')
  return at > 0 ? `${ref.slice(at + 2)} (${ref.slice(0, at)})` : ref
}

/** The signed-in Conduit user's role, from the same /session call the navbar uses. */
export function useSessionRole(): string | null {
  const [role, setRole] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch('/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setRole(data?.user?.role ?? null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return role
}

export const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-60'
export const primaryButton =
  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer'
export const secondaryButton =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer'
