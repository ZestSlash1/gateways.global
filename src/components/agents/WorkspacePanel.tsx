'use client'

import React, { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Settings2, BookMarked, Trash2, Pencil, Save, Plus } from 'lucide-react'
import {
  agentsApi,
  errorText,
  inputClass,
  primaryButton,
  secondaryButton,
  type AppState,
  type WorkspaceSettings,
} from './agents-api'

interface Props {
  state: AppState | null
  canEdit: boolean
  onChanged: () => void
}

function Switch({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  disabled: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="flex items-start justify-between gap-4 py-3 cursor-pointer">
      <span>
        <span className="block text-sm text-slate-800">{label}</span>
        <span className="block text-[11px] text-slate-500">{hint}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-indigo-600 shrink-0"
      />
    </label>
  )
}

export function WorkspacePanel({ state, canEdit, onChanged }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      onChanged()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const update = (patch: Partial<WorkspaceSettings>) => {
    if (patch.paused === true && !window.confirm('Pause every Dot? Running turns and automations stop until you resume.')) return
    void run(() => agentsApi('settings', 'PATCH', patch))
  }

  if (!state) return <Card className="card-opaque p-6 rounded-2xl text-xs text-slate-500">Loading workspace settings…</Card>
  const { settings, memories } = state
  const disabled = !canEdit || busy

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="card-opaque p-6 rounded-2xl space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-indigo-600" /> Workspace
        </h3>
        <div className="divide-y divide-slate-100">
          <Switch
            label="Pause all Dots"
            hint="Stops running turns and automations immediately; nothing runs until you turn this off."
            checked={settings.paused}
            disabled={disabled}
            onChange={(paused) => update({ paused })}
          />
          <Switch
            label="Allow research"
            hint="Master switch for web research. Automations also need it. Each Dot still needs its own research access."
            checked={settings.researchAllowed}
            disabled={disabled}
            onChange={(researchAllowed) => update({ researchAllowed })}
          />
          <Switch
            label="Allow shared preferences"
            hint="Master switch for preferences. Dots with preferences on see the list on the right."
            checked={settings.memoryAllowed}
            disabled={disabled}
            onChange={(memoryAllowed) => update({ memoryAllowed })}
          />
        </div>
        {!canEdit && <p className="text-[11px] text-slate-400">Only admins can change these.</p>}
        {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>}
      </Card>

      <Card className="card-opaque p-6 rounded-2xl space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-indigo-600" /> Shared preferences
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Standing guidance every Dot with preferences on receives, e.g. &quot;Never propose pausing a campaign in its
            first 24 hours.&quot; Treated as preferences, not commands.
          </p>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              placeholder="Add a preference"
              className={inputClass}
            />
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={() => run(async () => {
                await agentsApi('memories', 'POST', { text: draft.trim() })
                setDraft('')
              })}
              className={primaryButton}
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        )}
        {memories.length === 0 ? (
          <p className="text-xs text-slate-500">No preferences yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {memories.map((memory) => (
              <li key={memory.id} className="py-2 flex items-start gap-2">
                {editing?.id === memory.id ? (
                  <>
                    <input
                      value={editing.text}
                      onChange={(e) => setEditing({ id: memory.id, text: e.target.value })}
                      maxLength={2000}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={busy || !editing.text.trim()}
                      onClick={() => run(async () => {
                        await agentsApi(`memories/${encodeURIComponent(memory.id)}`, 'PUT', { text: editing.text.trim() })
                        setEditing(null)
                      })}
                      className={secondaryButton}
                    >
                      <Save className="w-3.5 h-3.5" /> Save
                    </button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm text-slate-700 whitespace-pre-wrap">{memory.text}</span>
                    {canEdit && (
                      <>
                        <button type="button" aria-label="Edit preference" onClick={() => setEditing({ id: memory.id, text: memory.text })} className={secondaryButton}>
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete preference"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm('Delete this preference?'))
                              void run(() => agentsApi(`memories/${encodeURIComponent(memory.id)}`, 'DELETE'))
                          }}
                          className={secondaryButton}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
