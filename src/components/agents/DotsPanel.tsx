'use client'

import React, { useState } from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Bot, Plus, Pencil, MessageSquare, Clock } from 'lucide-react'
import { DotEditor } from './DotEditor'
import {
  describeModel,
  primaryButton,
  secondaryButton,
  type Automation,
  type ModelCatalog,
  type Workspace,
} from './agents-api'

interface Props {
  workspace: Workspace
  catalog: ModelCatalog | null
  dotModels: Record<string, string>
  automations: Automation[]
  canEdit: boolean
  onChanged: () => void
  onChat: (dotId: string) => void
}

const on = 'text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200'
const off = 'text-[10px] bg-slate-50 text-slate-500 border-slate-200'

export function DotsPanel({ workspace, catalog, dotModels, automations, canEdit, onChanged, onChat }: Props) {
  // null: list only; 'new': creating; otherwise the id of the Dot being edited.
  const [editing, setEditing] = useState<string | null>(null)
  const spaceName = (id: string) => workspace.spaces.find((space) => space.id === id)?.name ?? 'Unknown Space'
  const editingDot = editing && editing !== 'new' ? workspace.dots.find((dot) => dot.id === editing) : undefined

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Each Dot is a specialist with its own instructions, model, Spaces, and access. {workspace.dots.length} Dot
          {workspace.dots.length === 1 ? '' : 's'} so far.
        </p>
        {canEdit && (
          <button type="button" onClick={() => setEditing('new')} className={primaryButton}>
            <Plus className="w-3.5 h-3.5" /> New Dot
          </button>
        )}
      </div>

      {editing && (
        <DotEditor
          key={editing}
          dot={editingDot}
          spaces={workspace.spaces}
          catalog={catalog}
          modelRef={editingDot ? (dotModels[editingDot.id] ?? null) : null}
          canEdit={canEdit}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      )}

      {workspace.dots.length === 0 ? (
        <Card className="card-opaque p-6 rounded-2xl text-xs text-slate-500">
          No Dots yet. {canEdit ? 'Create one to start.' : 'Ask an admin to create one.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {workspace.dots.map((dot) => {
            const active = automations.filter(
              (task) => task.dotId === dot.id && !['cancelled', 'completed'].includes(task.status)
            ).length
            return (
              <Card key={dot.id} className="card-opaque p-5 rounded-2xl flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Bot className="w-4 h-4 text-indigo-600" /> {dot.name}
                  </h3>
                  <Badge variant="outline" className="text-[10px] text-indigo-700 border-indigo-200 bg-indigo-50 max-w-[55%] truncate">
                    {describeModel(dotModels[dot.id])}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 line-clamp-3 flex-1">{dot.instructions}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline" className={off}>
                    Space: {spaceName(dot.spaceId)}
                    {dot.spaceIds.length > 1 ? ` +${dot.spaceIds.length - 1}` : ''}
                  </Badge>
                  <Badge variant="outline" className={dot.researchAllowed ? on : off}>
                    Research {dot.researchAllowed ? 'on' : 'off'}
                  </Badge>
                  <Badge variant="outline" className={dot.memoryAllowed ? on : off}>
                    Preferences {dot.memoryAllowed ? 'on' : 'off'}
                  </Badge>
                  <Badge variant="outline" className={active ? on : off}>
                    <Clock className="w-3 h-3 mr-1" />
                    {active} automation{active === 1 ? '' : 's'}
                  </Badge>
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => onChat(dot.id)} className={secondaryButton}>
                    <MessageSquare className="w-3.5 h-3.5" /> Chat
                  </button>
                  <button type="button" onClick={() => setEditing(dot.id)} className={secondaryButton}>
                    <Pencil className="w-3.5 h-3.5" /> {canEdit ? 'Edit' : 'View'}
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
