'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Save, X, Cpu, AlertTriangle } from 'lucide-react'
import {
  agentsApi,
  errorText,
  describeModel,
  inputClass,
  primaryButton,
  secondaryButton,
  type ComputerPermissions,
  type ComputerStatus,
  type Dot,
  type ModelCatalog,
  type Space,
} from './agents-api'

const NEW_SPACE = '__new__'

interface Props {
  dot?: Dot
  spaces: Space[]
  catalog: ModelCatalog | null
  modelRef: string | null
  canEdit: boolean
  onSaved: (dotId: string) => void
  onCancel: () => void
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  hint,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
  label: string
  hint: string
}) {
  return (
    <label className="flex items-start gap-3 py-1.5 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-indigo-600"
      />
      <span>
        <span className="block text-sm text-slate-800">{label}</span>
        <span className="block text-[11px] text-slate-500">{hint}</span>
      </span>
    </label>
  )
}

export function DotEditor({ dot, spaces, catalog, modelRef, canEdit, onSaved, onCancel }: Props) {
  const [name, setName] = useState(dot?.name ?? '')
  const [instructions, setInstructions] = useState(dot?.instructions ?? '')
  const [model, setModel] = useState(modelRef ?? '')
  const [spaceId, setSpaceId] = useState(dot?.spaceId ?? spaces[0]?.id ?? NEW_SPACE)
  const [newSpace, setNewSpace] = useState('')
  const [extraSpaces, setExtraSpaces] = useState<string[]>(
    (dot?.spaceIds ?? []).filter((id) => id !== dot?.spaceId)
  )
  const [researchAllowed, setResearchAllowed] = useState(dot?.researchAllowed ?? false)
  const [memoryAllowed, setMemoryAllowed] = useState(dot?.memoryAllowed ?? false)
  const [computer, setComputer] = useState<ComputerStatus | null>(null)
  const [computerPerms, setComputerPerms] = useState<ComputerPermissions | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!dot) return
    let cancelled = false
    agentsApi<ComputerStatus>(`dots/${encodeURIComponent(dot.id)}/computer`)
      .then((status) => {
        if (cancelled) return
        setComputer(status)
        setComputerPerms(status.permissions)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [dot])

  // Group the catalog by source for the model picker; keep a stored model that has gone offline.
  const modelGroups = useMemo(() => {
    const groups = new Map<string, { ref: string; id: string; isPaid?: boolean }[]>()
    for (const item of catalog?.models ?? []) {
      groups.set(item.source, [
        ...(groups.get(item.source) ?? []),
        { ref: item.ref, id: item.id, isPaid: item.isPaid },
      ])
    }
    return [...groups.entries()]
  }, [catalog])
  const modelKnown = !model || (catalog?.models ?? []).some((item) => item.ref === model)
  const selectedModelItem = (catalog?.models ?? []).find((item) => item.ref === model)
  const isCurrentModelPaid = selectedModelItem?.isPaid === true

  const nameOk = name.trim().length >= 1 && name.trim().length <= 40
  const instructionsOk = instructions.trim().length >= 3 && instructions.trim().length <= 2000
  const spaceOk = spaceId !== NEW_SPACE || newSpace.trim().length >= 1
  const valid = nameOk && instructionsOk && spaceOk

  const save = async () => {
    if (!valid || !canEdit) return
    setSaving(true)
    setError(null)
    try {
      let mainSpace = spaceId
      if (spaceId === NEW_SPACE) {
        const created = await agentsApi<Space>('spaces', 'POST', { name: newSpace.trim(), description: '' })
        mainSpace = created.id
      }
      // Upstream requires the Dot's Space list to include its main Space.
      const spaceIds = [...new Set([mainSpace, ...extraSpaces.filter((id) => id !== mainSpace)])]
      const fields = {
        name: name.trim(),
        instructions: instructions.trim(),
        researchAllowed,
        memoryAllowed,
        spaceId: mainSpace,
        spaceIds,
      }
      const saved = dot
        ? await agentsApi<Dot>(`dots/${encodeURIComponent(dot.id)}`, 'PUT', fields)
        : await agentsApi<Dot>('dots', 'POST', fields)
      if ((model || null) !== (modelRef || null)) {
        await agentsApi(`conduit/dots/${encodeURIComponent(saved.id)}/model`, 'PUT', { modelRef: model || null })
      }
      if (
        dot &&
        computer?.configured &&
        computerPerms &&
        JSON.stringify(computerPerms) !== JSON.stringify(computer.permissions)
      ) {
        await agentsApi(`dots/${encodeURIComponent(dot.id)}/computer/permissions`, 'PATCH', computerPerms)
      }
      onSaved(saved.id)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const setPerm = (key: keyof ComputerPermissions, value: boolean) =>
    setComputerPerms((current) => (current ? { ...current, [key]: value } : current))

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">{dot ? `Edit ${dot.name}` : 'New Dot'}</h3>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          <X className="w-3.5 h-3.5" /> Close
        </button>
      </div>
      {!canEdit && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          You can view this Dot. Only admins can change it.
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              disabled={!canEdit}
              placeholder="e.g. Deliverability"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Role instructions</span>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={8}
              maxLength={2000}
              disabled={!canEdit}
              placeholder="What this Dot is responsible for, what it should check, and how it should report."
              className={inputClass}
            />
            <span className={`block text-[11px] ${instructionsOk || !instructions ? 'text-slate-400' : 'text-rose-600'}`}>
              {instructions.trim().length} / 2,000 characters (at least 3)
            </span>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Model</span>
            <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!canEdit} className={inputClass}>
              <option value="">
                Default: {describeModel(catalog?.primary)}
                {catalog?.fallback ? `, falls back to ${describeModel(catalog.fallback)}` : ''}
              </option>
              {!modelKnown && <option value={model}>{describeModel(model)} (not listed right now)</option>}
              {modelGroups.map(([source, items]) => (
                <optgroup key={source} label={source === 'omniroute' ? 'OmniRoute' : source === 'bonsai' ? 'Bonsai (home PC)' : source}>
                  {items.map((item) => (
                    <option key={item.ref} value={item.ref}>
                      {item.id}
                      {item.isPaid ? ' 💳 (Paid)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {isCurrentModelPaid && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs mt-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>
                  <strong>Paid Model Notice:</strong> Running turns on this model will incur API usage charges on the provider account.
                </span>
              </div>
            )}
            <span className="block text-[11px] text-slate-400">
              {(catalog?.sources ?? [])
                .map((s) => `${s.name}: ${s.ok ? `${s.count} models` : 'offline'}`)
                .join(' · ') || 'Loading models…'}
              . Only models that can use tools are listed.
            </span>
          </label>
        </div>

        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">Main Space (where its pages are saved)</span>
            <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)} disabled={!canEdit} className={inputClass}>
              {spaces.map((space) => (
                <option key={space.id} value={space.id}>
                  {space.name}
                </option>
              ))}
              <option value={NEW_SPACE}>New Space…</option>
            </select>
            {spaceId === NEW_SPACE && (
              <input
                value={newSpace}
                onChange={(e) => setNewSpace(e.target.value)}
                maxLength={60}
                disabled={!canEdit}
                placeholder="New Space name"
                className={`${inputClass} mt-2`}
              />
            )}
          </label>
          {spaces.length > 1 && (
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold text-slate-700">Also allowed to read and write</legend>
              {spaces
                .filter((space) => space.id !== spaceId)
                .map((space) => (
                  <label key={space.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-indigo-600"
                      disabled={!canEdit}
                      checked={extraSpaces.includes(space.id)}
                      onChange={(e) =>
                        setExtraSpaces((current) =>
                          e.target.checked ? [...current, space.id] : current.filter((id) => id !== space.id)
                        )
                      }
                    />
                    {space.name}
                  </label>
                ))}
            </fieldset>
          )}
          <div>
            <span className="text-xs font-semibold text-slate-700">Access</span>
            <Toggle
              checked={researchAllowed}
              onChange={setResearchAllowed}
              disabled={!canEdit}
              label="Web research"
              hint="Search and read public web pages (sends queries to Parallel). Needed for automations."
            />
            <Toggle
              checked={memoryAllowed}
              onChange={setMemoryAllowed}
              disabled={!canEdit}
              label="Shared preferences"
              hint="Sees the workspace preferences listed on the Workspace tab."
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Every Dot can read the Conduit overview and propose actions; operators approve each one.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" /> Computer apps
            </span>
            {!dot ? (
              <p className="text-[11px] text-slate-500 mt-1">Save the Dot first to manage its computer.</p>
            ) : !computer ? (
              <p className="text-[11px] text-slate-500 mt-1">Checking…</p>
            ) : !computer.configured || !computerPerms ? (
              <p className="text-[11px] text-slate-500 mt-1">
                Dot computers are not enabled on this server. They give a Dot its own sandboxed browser, files, and
                shell; turning them on is a separate server deploy.
              </p>
            ) : (
              <div className="mt-1">
                <Toggle checked={computerPerms.enabled} onChange={(v) => setPerm('enabled', v)} disabled={!canEdit} label="Computer" hint={`Currently ${computer.state}.`} />
                <Toggle checked={computerPerms.browser} onChange={(v) => setPerm('browser', v)} disabled={!canEdit || !computerPerms.enabled} label="Browser" hint="Browse websites inside the Dot's container." />
                <Toggle checked={computerPerms.files} onChange={(v) => setPerm('files', v)} disabled={!canEdit || !computerPerms.enabled} label="Files" hint="Read and write files in its workspace." />
                <Toggle checked={computerPerms.shell} onChange={(v) => setPerm('shell', v)} disabled={!canEdit || !computerPerms.enabled} label="Shell" hint="Run commands inside its container, never on the host." />
              </div>
            )}
          </div>
        </div>
      </div>

      {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}
      {canEdit && (
        <div className="flex justify-end">
          <button type="button" onClick={save} disabled={!valid || saving} className={primaryButton}>
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : dot ? 'Save changes' : 'Create Dot'}
          </button>
        </div>
      )}
    </Card>
  )
}
