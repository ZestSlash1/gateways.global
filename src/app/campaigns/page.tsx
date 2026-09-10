'use client'

import React, { useState, useMemo, useRef, Suspense, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useCampaignStore, type Campaign } from '@/lib/campaign-store'
import { useGsapEntrance } from '@/lib/gsap-hooks'
import { CampaignsHeader } from '@/components/campaigns/CampaignsHeader'
import { CampaignCard } from '@/components/campaigns/CampaignCard'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Search,
  X,
  Rocket,
  Send,
  Plus,
  Filter,
  Sparkles,
  Layers,
  CheckCircle2,
  Pause,
  FileText,
} from 'lucide-react'

type FilterTab = 'all' | 'active' | 'draft' | 'completed'

function CampaignsPageContent() {
  const { campaigns, setBlastModalOpen, domain } = useCampaignStore()
  const searchParams = useSearchParams()

  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Auto-trigger blast studio modal if query param blast=new is present
  useEffect(() => {
    if (searchParams.get('blast') === 'new') {
      setBlastModalOpen(true)
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/campaigns')
      }
    }
  }, [searchParams, setBlastModalOpen])

  // Refs for GSAP staggered entrance
  const headerRef = useRef<HTMLDivElement>(null)
  const filterRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  useGsapEntrance([headerRef, filterRef, contentRef])

  // Tab counts
  const counts = useMemo(() => {
    return {
      all: campaigns.length,
      active: campaigns.filter((c) => c.status === 'running' || c.status === 'paused').length,
      draft: campaigns.filter((c) => c.status === 'draft').length,
      completed: campaigns.filter((c) => c.status === 'completed').length,
    }
  }, [campaigns])

  // Filter and search logic
  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      // Tab matching
      if (activeTab === 'active' && c.status !== 'running' && c.status !== 'paused') {
        return false
      }
      if (activeTab === 'draft' && c.status !== 'draft') {
        return false
      }
      if (activeTab === 'completed' && c.status !== 'completed') {
        return false
      }

      // Search matching
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const nameMatch = c.name.toLowerCase().includes(q)
        const subjectMatch = c.subject.toLowerCase().includes(q)
        const domainMatch = c.domain?.toLowerCase().includes(q)
        return nameMatch || subjectMatch || domainMatch
      }

      return true
    })
  }, [campaigns, activeTab, searchQuery])

  const handleClearFilters = () => {
    setActiveTab('all')
    setSearchQuery('')
  }

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Header with Aggregate Metrics */}
      <CampaignsHeader ref={headerRef} />

      {/* 2. Filter Tabs and Search Bar */}
      <div
        ref={filterRef}
        className="card-opaque p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-600'
            }`}
          >
            <span>All Blasts</span>
            <Badge
              variant="outline"
              className={`text-[10px] px-1.5 py-0 border-0 ${
                activeTab === 'all' ? 'bg-indigo-700/60 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {counts.all}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'active'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-600'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>Active</span>
            <Badge
              variant="outline"
              className={`text-[10px] px-1.5 py-0 border-0 ${
                activeTab === 'active'
                  ? 'bg-emerald-700/60 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {counts.active}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('draft')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'draft'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-600'
            }`}
          >
            <span>Drafts</span>
            <Badge
              variant="outline"
              className={`text-[10px] px-1.5 py-0 border-0 ${
                activeTab === 'draft'
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {counts.draft}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'completed'
                ? 'bg-violet-600 text-white shadow-xs'
                : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-600'
            }`}
          >
            <span>Completed</span>
            <Badge
              variant="outline"
              className={`text-[10px] px-1.5 py-0 border-0 ${
                activeTab === 'completed'
                  ? 'bg-violet-700/60 text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {counts.completed}
            </Badge>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search blasts by name or subject..."
            className="pl-8 pr-8 py-1.5 text-xs bg-slate-50/70 border-slate-200 rounded-xl focus:bg-white transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="p-1 rounded-full text-slate-400 hover:text-slate-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 3. Campaign Grid or Empty State */}
      <div ref={contentRef}>
        {filteredCampaigns.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredCampaigns.map((campaign) => (
              <CampaignCard key={campaign.id} campaign={campaign} />
            ))}
          </div>
        ) : (
          /* Empty State */
          <div className="card-opaque p-10 rounded-2xl text-center flex flex-col items-center justify-center max-w-md mx-auto space-y-4 border border-dashed border-slate-300">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shadow-xs">
              <Send className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                {campaigns.length === 0
                  ? 'No campaigns created yet'
                  : 'No matching campaigns found'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {campaigns.length === 0
                  ? `Launch your first outbound email blast across the ${
                      domain || 'gateways.global'
                    } warmup fleet with verified deliverability.`
                  : 'Try adjusting your search criteria or switching to the All Blasts filter.'}
              </p>
            </div>

            {campaigns.length === 0 ? (
              <button
                type="button"
                onClick={() => setBlastModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
              >
                <Plus className="w-4 h-4" />
                <span>Launch First Blast</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function CampaignsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-400 text-xs">
          Loading campaigns hub...
        </div>
      }
    >
      <CampaignsPageContent />
    </Suspense>
  )
}
