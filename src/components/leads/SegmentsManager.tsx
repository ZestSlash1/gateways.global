'use client'

import React, { useState } from 'react'
import {
  useLeadsStore,
  type Segment,
  type LeadStatus,
} from '@/lib/leads-store'
import {
  Users,
  PhoneCall,
  Flame,
  Sparkles,
  AlertTriangle,
  Plus,
  Check,
  Filter,
  Layers,
  ChevronRight,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'

export function SegmentsManager() {
  const { leads, activeSegment, setActiveSegment, segments, addSegment } =
    useLeadsStore()

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [newSegmentName, setNewSegmentName] = useState('')
  const [newSegmentDescription, setNewSegmentDescription] = useState('')
  const [newSegmentStatus, setNewSegmentStatus] = useState<LeadStatus | 'all'>('all')
  const [newSegmentMinScore, setNewSegmentMinScore] = useState<number>(75)
  const [newSegmentTag, setNewSegmentTag] = useState('')

  // Calculate segment counts
  const getSegmentCount = (segmentId: string) => {
    switch (segmentId) {
      case 'all':
        return leads.length
      case 'callback-priority':
        return leads.filter(
          (l) =>
            l.status === 'callback-requested' ||
            l.tags.some((t) => t.toLowerCase().includes('callback'))
        ).length
      case 'high-intent':
        return leads.filter(
          (l) =>
            l.score >= 80 ||
            l.tags.some(
              (t) => t.toLowerCase().includes('intent') || t.toLowerCase().includes('enterprise')
            )
        ).length
      case 'warm-leads':
        return leads.filter((l) => l.score >= 50 && l.score < 80).length
      case 'bounced-risk':
        return leads.filter((l) => l.status === 'bounced' || l.status === 'unsubscribed').length
      default: {
        const seg = segments.find((s) => s.id === segmentId)
        if (!seg) return 0
        return leads.filter((l) => {
          if (seg.filterStatus && l.status !== seg.filterStatus) return false
          if (seg.minScore && l.score < seg.minScore) return false
          if (seg.filterTag && !l.tags.some((t) => t.toLowerCase() === seg.filterTag?.toLowerCase()))
            return false
          return true
        }).length
      }
    }
  }

  const handleCreateSegment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newSegmentName.trim()) return

    const newSeg: Segment = {
      id: `seg-${Date.now().toString(36)}`,
      name: newSegmentName.trim(),
      description: newSegmentDescription.trim() || 'Custom audience segment filter',
      badgeColor: '#3382F9',
      iconType: 'sparkles',
      filterStatus: newSegmentStatus === 'all' ? undefined : newSegmentStatus,
      minScore: newSegmentMinScore > 0 ? newSegmentMinScore : undefined,
      filterTag: newSegmentTag.trim() || undefined,
    }

    addSegment(newSeg)
    setCreateModalOpen(false)
    setNewSegmentName('')
    setNewSegmentDescription('')
    setNewSegmentTag('')
  }

  const getSegmentIcon = (id: string, iconType?: string) => {
    switch (id) {
      case 'all':
        return <Users className="w-4 h-4 text-[#3382F9]" />
      case 'callback-priority':
        return <PhoneCall className="w-4 h-4 text-[#F79009]" />
      case 'high-intent':
        return <Flame className="w-4 h-4 text-[#2E8B57]" />
      case 'warm-leads':
        return <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
      case 'bounced-risk':
        return <AlertTriangle className="w-4 h-4 text-[#E11D48]" />
      default:
        return <Layers className="w-4 h-4 text-[#3382F9]" />
    }
  }

  return (
    <div className="space-y-3">
      {/* Segment Bar Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-500" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Audience Segments &amp; Smart Views
          </h3>
        </div>

        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 shadow-xs hover:shadow transition-all"
        >
          <Plus className="w-3.5 h-3.5 text-[#3382F9]" />
          <span>New Segment</span>
        </button>
      </div>

      {/* Quick Segment Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {segments.map((seg) => {
          const isActive = activeSegment === seg.id
          const count = getSegmentCount(seg.id)

          return (
            <button
              key={seg.id}
              type="button"
              onClick={() => setActiveSegment(seg.id)}
              className={`p-3.5 rounded-2xl text-left transition-all duration-200 flex flex-col justify-between relative group ${
                isActive
                  ? 'bg-white border-2 border-[#0A041A] shadow-md ring-2 ring-[#0A041A]/5'
                  : 'bg-white/80 hover:bg-white border border-slate-200/80 hover:border-slate-300 shadow-xs'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                    isActive ? 'bg-[#0A041A] text-white' : 'bg-slate-100'
                  }`}
                >
                  {isActive ? (
                    <Check className="w-4 h-4 text-[#6DC786]" />
                  ) : (
                    getSegmentIcon(seg.id, seg.iconType)
                  )}
                </div>

                <span
                  className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                    isActive
                      ? 'bg-[#0A041A] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count.toLocaleString()}
                </span>
              </div>

              <div className="mt-3">
                <div className="text-xs font-bold text-slate-900 group-hover:text-[#3382F9] transition-colors">
                  {seg.name}
                </div>
                <div className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                  {seg.description || 'Audience slice'}
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Create Segment Modal */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent open={createModalOpen} className="sm:max-w-md rounded-3xl p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#3382F9]" />
              Create Custom Audience Segment
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Define filter criteria, delivery rules, or engagement thresholds to partition your contact list.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSegment} className="space-y-3.5 pt-1">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Segment Name</label>
              <input
                type="text"
                required
                placeholder="e.g., Q4 FinTech Growth Executives"
                value={newSegmentName}
                onChange={(e) => setNewSegmentName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Description</label>
              <input
                type="text"
                placeholder="e.g., Decision makers with active telemetry and high intent"
                value={newSegmentDescription}
                onChange={(e) => setNewSegmentDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Lead Status</label>
                <select
                  value={newSegmentStatus}
                  onChange={(e) => setNewSegmentStatus(e.target.value as LeadStatus | 'all')}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none bg-white"
                >
                  <option value="all">Any Status</option>
                  <option value="active">Active (Verified)</option>
                  <option value="callback-requested">Callback Ready</option>
                  <option value="bounced">Bounced</option>
                  <option value="unsubscribed">Opted-Out</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">Min. Health Score</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={newSegmentMinScore}
                  onChange={(e) => setNewSegmentMinScore(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Tag Filter (Optional)</label>
              <input
                type="text"
                placeholder="e.g., Fintech, Enterprise, or SaaS"
                value={newSegmentTag}
                onChange={(e) => setNewSegmentTag(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dispatch-pill-dark px-5 py-2 text-xs font-semibold"
              >
                Create Segment
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
