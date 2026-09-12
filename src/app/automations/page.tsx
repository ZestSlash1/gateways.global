'use client'

import React, { useState } from 'react'
import {
  GitFork,
  Play,
  Pause,
  Plus,
  Clock,
  Mail,
  PhoneCall,
  CheckCircle2,
  AlertCircle,
  ArrowDown,
  ArrowRight,
  Sparkles,
  Users,
  Zap,
  Layers,
  ChevronRight,
  Sliders,
  ShieldCheck,
  Smartphone,
  ExternalLink,
  Search,
  Filter,
} from 'lucide-react'

export interface WorkflowStep {
  id: string
  type: 'trigger' | 'delay' | 'action' | 'branch'
  title: string
  subtitle: string
  iconType: 'phone' | 'mail' | 'clock' | 'fork' | 'sparkles' | 'user'
  badge?: string
  config?: Record<string, string>
  yesBranch?: {
    title: string
    action: string
    conversionRate: string
  }
  noBranch?: {
    title: string
    action: string
    dropoffRate: string
  }
}

export interface AutomationWorkflow {
  id: string
  name: string
  category: 'Inbound Response' | 'Lead Capture' | 'Warmup Ramp' | 'Re-Engagement'
  description: string
  active: boolean
  enrolledCount: number
  completedCount: number
  callConversions: number
  conversionRate: string
  updatedAt: string
  steps: WorkflowStep[]
}

const initialWorkflows: AutomationWorkflow[] = [
  {
    id: 'wf-1',
    name: 'Inbound Callback Follow-up Trigger',
    category: 'Inbound Response',
    description:
      'Instantly dispatches priority confirmation email and SMS with direct agent calendar link whenever a prospect calls the inbound phone bridge.',
    active: true,
    enrolledCount: 3420,
    completedCount: 3180,
    callConversions: 485,
    conversionRate: '14.2%',
    updatedAt: '2 hours ago',
    steps: [
      {
        id: 's1-trig',
        type: 'trigger',
        title: 'Prospect Dials Inbound Direct Line',
        subtitle: 'DID +1 (888) 492-7100 captures caller ID & audio session',
        iconType: 'phone',
        badge: 'Trigger Event',
      },
      {
        id: 's1-delay',
        type: 'delay',
        title: 'Wait 2 Minutes',
        subtitle: 'Allows caller to finish voicemail or connect with live rep',
        iconType: 'clock',
        badge: 'Buffer Delay',
      },
      {
        id: 's1-action',
        type: 'action',
        title: 'Send Personalized Confirmation Email with Callback CTA',
        subtitle: 'Subject: "Connecting regarding your call to Gateways Global" + Direct Line button',
        iconType: 'mail',
        badge: 'Email Dispatch',
      },
      {
        id: 's1-branch',
        type: 'branch',
        title: 'Condition: Inbound Call Answered & Scheduled?',
        subtitle: 'Evaluates Twilio / Asterisk telephony webhook status',
        iconType: 'fork',
        badge: 'Smart Branch',
        yesBranch: {
          title: 'Call Completed (Yes)',
          action: 'Tag lead as "Hot Inbound" & sync CRM calendar',
          conversionRate: '68% Win Rate',
        },
        noBranch: {
          title: 'Missed Call (No)',
          action: 'Queue automated SMS reply with direct ringback link',
          dropoffRate: '32% Retry Pool',
        },
      },
    ],
  },
  {
    id: 'wf-2',
    name: 'New Lead Fast-Response',
    category: 'Lead Capture',
    description:
      'Dispatches high-priority introductory email within 60 seconds of CSV import or webhook lead ingestion, rotating to warmest sender mailbox.',
    active: true,
    enrolledCount: 11200,
    completedCount: 10400,
    callConversions: 594,
    conversionRate: '5.3%',
    updatedAt: 'Yesterday',
    steps: [
      {
        id: 's2-trig',
        type: 'trigger',
        title: 'New Lead Ingested into Audience Pool',
        subtitle: 'CSV upload, Zapier, or n8n webhook registration',
        iconType: 'user',
        badge: 'Trigger Event',
      },
      {
        id: 's2-delay',
        type: 'delay',
        title: 'Wait 45 Seconds (Natural Human Jitter)',
        subtitle: 'Staggers sending headers to maintain SPF/DKIM alignment',
        iconType: 'clock',
        badge: 'Throttle Delay',
      },
      {
        id: 's2-action',
        type: 'action',
        title: 'Send AI-Personalized Icebreaker with Phone CTA',
        subtitle: 'Subject: "{{company}} deliverability benchmark + direct line test"',
        iconType: 'sparkles',
        badge: 'AI Dispatch',
      },
      {
        id: 's2-branch',
        type: 'branch',
        title: 'Condition: Email Opened Within 4 Hours?',
        subtitle: 'Detects zero-pixel tracking telemetry event',
        iconType: 'fork',
        badge: 'Smart Branch',
        yesBranch: {
          title: 'Opened Quickly (Yes)',
          action: 'Notify SDR on Slack & prime for warm callback',
          conversionRate: '46.8% Open Rate',
        },
        noBranch: {
          title: 'Unopened (No)',
          action: 'Schedule Day 3 follow-up variation via secondary mailbox',
          dropoffRate: '53.2% Re-queue',
        },
      },
    ],
  },
  {
    id: 'wf-3',
    name: 'Cold Outreach Warmup Ramp',
    category: 'Warmup Ramp',
    description:
      'Automates multi-day low-volume seed sends to verify inbox placement and build sender reputation across new domains.',
    active: true,
    enrolledCount: 4800,
    completedCount: 4120,
    callConversions: 112,
    conversionRate: '2.3%',
    updatedAt: '3 days ago',
    steps: [
      {
        id: 's3-trig',
        type: 'trigger',
        title: 'New Sending Domain Added to Pool',
        subtitle: 'Domain passes initial SPF & DKIM nameserver validation',
        iconType: 'sparkles',
        badge: 'Warmup Trigger',
      },
      {
        id: 's3-delay',
        type: 'delay',
        title: 'Wait 24 Hours Between Ramp Steps',
        subtitle: 'Enforces sleep hours (21:00 to 07:00 local time)',
        iconType: 'clock',
        badge: 'Pacing Guard',
      },
      {
        id: 's3-action',
        type: 'action',
        title: 'Dispatch Low-Footprint Deliverability Probe',
        subtitle: 'Plain-text conversational message with zero tracking links',
        iconType: 'mail',
        badge: 'Probe Send',
      },
      {
        id: 's3-branch',
        type: 'branch',
        title: 'Condition: Inboxed Without Spam Trap Hit?',
        subtitle: 'Checks spam foldering rate via test seed inboxes',
        iconType: 'fork',
        badge: 'Safety Branch',
        yesBranch: {
          title: 'Clean Inbox (Yes)',
          action: 'Advance domain ramp quota by +25% for tomorrow',
          conversionRate: '99.2% Health',
        },
        noBranch: {
          title: 'Spam Hit (No)',
          action: 'Pause blasts immediately & trigger DKIM re-verification',
          dropoffRate: '0.8% Warning',
        },
      },
    ],
  },
  {
    id: 'wf-4',
    name: '3-Day Unresponsive Re-Engagement',
    category: 'Re-Engagement',
    description:
      'Triggers a high-impact "quick question" follow-up with direct telephone callback CTA if initial blast receives no opens or replies in 72 hours.',
    active: true,
    enrolledCount: 5430,
    completedCount: 4280,
    callConversions: 259,
    conversionRate: '4.8%',
    updatedAt: '5 days ago',
    steps: [
      {
        id: 's4-trig',
        type: 'trigger',
        title: 'Prospect Has Zero Opens / Replies for 72 Hours',
        subtitle: 'Monitored across primary campaign blast batches',
        iconType: 'clock',
        badge: 'Inactivity Trigger',
      },
      {
        id: 's4-delay',
        type: 'delay',
        title: 'Wait for Prospect Golden Hour (10:00 AM Local)',
        subtitle: 'Calculated via hourly response heatmap engine',
        iconType: 'clock',
        badge: 'Smart Pacing',
      },
      {
        id: 's4-action',
        type: 'action',
        title: 'Send Direct-Response "Permission to Close" Email',
        subtitle: 'Subject: "Permission to close your file, {{firstName}}?" + Direct Phone CTA',
        iconType: 'phone',
        badge: 'Breakup Email',
      },
      {
        id: 's4-branch',
        type: 'branch',
        title: 'Condition: Inbound Call or Reply Received?',
        subtitle: 'Listens for telephone bridge event or IMAP inbox reply',
        iconType: 'fork',
        badge: 'Outcome Branch',
        yesBranch: {
          title: 'Callback Received (Yes)',
          action: 'Route caller to priority VIP queue with custom audio brief',
          conversionRate: '28.4% Re-hook',
        },
        noBranch: {
          title: 'Still Silent (No)',
          action: 'Move to 60-day cooloff suppression pool automatically',
          dropoffRate: '71.6% Suppressed',
        },
      },
    ],
  },
]

const recentActivityLogs = [
  {
    id: 'log-1',
    lead: 'elena.rostova@vanguardtech.co',
    workflow: 'Inbound Callback Follow-up Trigger',
    event: 'Inbound phone call received (+1 888-492-7100)',
    time: '2 minutes ago',
    status: 'converted',
  },
  {
    id: 'log-2',
    lead: 'marcus.vance@hypergrowth.com',
    workflow: 'New Lead Fast-Response',
    event: 'Fast-response email delivered via alex@gateways.global',
    time: '14 minutes ago',
    status: 'in-flight',
  },
  {
    id: 'log-3',
    lead: 'jordan.lee@finscale.org',
    workflow: '3-Day Unresponsive Re-Engagement',
    event: 'Branch condition met: Clicked phone callback CTA button',
    time: '38 minutes ago',
    status: 'converted',
  },
  {
    id: 'log-4',
    lead: 'sarah.k@acmelogistics.io',
    workflow: 'Cold Outreach Warmup Ramp',
    event: 'Stage 2 ramp probe inboxed with 100% DKIM score',
    time: '1 hour ago',
    status: 'completed',
  },
]

export default function AutomationsPage() {
  const [workflows, setWorkflows] = useState<AutomationWorkflow[]>(initialWorkflows)
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>('wf-1')
  const [isNewModalOpen, setIsNewModalOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // New Workflow Form State
  const [newWfName, setNewWfName] = useState('')
  const [newWfCategory, setNewWfCategory] = useState<AutomationWorkflow['category']>('Inbound Response')
  const [newWfTrigger, setNewWfTrigger] = useState('Inbound Phone Call Event')
  const [newWfDelay, setNewWfDelay] = useState('Wait 5 Minutes')
  const [newWfSubject, setNewWfSubject] = useState('Quick question regarding your phone call')
  const [newWfPhoneCta, setNewWfPhoneCta] = useState(true)

  const selectedWorkflow = workflows.find((w) => w.id === selectedWorkflowId) || workflows[0]

  const handleToggleWorkflow = (id: string) => {
    setWorkflows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, active: !w.active } : w))
    )
  }

  const handleCreateWorkflow = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newWfName.trim()) return

    const newId = `wf-${Date.now()}`
    const createdWf: AutomationWorkflow = {
      id: newId,
      name: newWfName.trim(),
      category: newWfCategory,
      description: `Automated ${newWfCategory.toLowerCase()} journey triggered on ${newWfTrigger.toLowerCase()}.`,
      active: true,
      enrolledCount: 1,
      completedCount: 0,
      callConversions: 0,
      conversionRate: '0.0%',
      updatedAt: 'Just created',
      steps: [
        {
          id: `step-${Date.now()}-1`,
          type: 'trigger',
          title: newWfTrigger,
          subtitle: 'Starts sequence automatically upon event detection',
          iconType: newWfTrigger.includes('Phone') ? 'phone' : 'user',
          badge: 'Trigger',
        },
        {
          id: `step-${Date.now()}-2`,
          type: 'delay',
          title: newWfDelay,
          subtitle: 'Pacing pause to respect prospect sleep hours & jitter',
          iconType: 'clock',
          badge: 'Delay',
        },
        {
          id: `step-${Date.now()}-3`,
          type: 'action',
          title: `Send Email: "${newWfSubject}"`,
          subtitle: newWfPhoneCta
            ? 'Includes direct phone callback button (+1 888-492-7100)'
            : 'Standard email dispatch via active mailbox pool',
          iconType: newWfPhoneCta ? 'phone' : 'mail',
          badge: 'Action',
        },
        {
          id: `step-${Date.now()}-4`,
          type: 'branch',
          title: 'Condition: Inbound Phone Callback Received?',
          subtitle: 'Routes caller to VIP agent queue or retries sequence',
          iconType: 'fork',
          badge: 'Branch',
          yesBranch: {
            title: 'Call Connected (Yes)',
            action: 'Mark lead as Qualified Inbound Opportunity',
            conversionRate: 'High Conversion',
          },
          noBranch: {
            title: 'No Callback (No)',
            action: 'Trigger secondary 48h re-engagement touchpoint',
            dropoffRate: 'Follow-up Queue',
          },
        },
      ],
    }

    setWorkflows([createdWf, ...workflows])
    setSelectedWorkflowId(newId)
    setNewWfName('')
    setIsNewModalOpen(false)
  }

  const filteredWorkflows = workflows.filter(
    (w) =>
      w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.category.toLowerCase().includes(searchQuery.toLowerCase())
  )

  // Overall stats
  const totalEnrolled = workflows.reduce((sum, w) => sum + w.enrolledCount, 0)
  const totalCompleted = workflows.reduce((sum, w) => sum + w.completedCount, 0)
  const totalConversions = workflows.reduce((sum, w) => sum + w.callConversions, 0)
  const activeCount = workflows.filter((w) => w.active).length

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-[#0A041A] text-white shadow-xs">
              <GitFork className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Automations & Inbound Telemetry Workflows
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Trigger-based subscriber journeys, fast-response email drip sequences, and telephone callback bridges.
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsNewModalOpen(true)}
          className="px-4 py-2 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Workflow</span>
        </button>
      </div>

      {/* Behance KPI Stat Cards (Boards 12 & 14 Inspiration) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Active Workflows</span>
            <GitFork className="w-4 h-4 text-[#3382F9]" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {activeCount} <span className="text-xs font-normal text-slate-400">/ {workflows.length} total</span>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
            <CheckCircle2 className="w-3 h-3" />
            <span>All nodes responding normally</span>
          </div>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Total Enrolled Leads</span>
            <Users className="w-4 h-4 text-[#3382F9]" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalEnrolled.toLocaleString()}
            </div>
          </div>
          <span className="text-[11px] text-slate-400 font-medium">
            Across 4 active automated pipelines
          </span>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Completed Journeys</span>
            <Layers className="w-4 h-4 text-[#6DC786]" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {totalCompleted.toLocaleString()}
            </div>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-[#6DC786] rounded-full"
              style={{ width: `${Math.round((totalCompleted / Math.max(1, totalEnrolled)) * 100)}%` }}
            />
          </div>
        </div>

        <div className="dispatch-card p-4 flex flex-col justify-between bg-gradient-to-br from-white via-indigo-50/20 to-emerald-50/20">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Inbound Call Conversions</span>
            <PhoneCall className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-black text-emerald-700 tracking-tight">
              {totalConversions.toLocaleString()}
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Average Conversion:</span>
            <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              6.2% Call CRT
            </span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Section: Workflows List (Left) + Visual Flow Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Workflows Catalog (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Active Workflow Pipelines
            </h3>

            {/* Quick Filter */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workflows..."
                className="pl-7 pr-3 py-1 bg-white border border-slate-200 rounded-full text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#3382F9]"
              />
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-2" />
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredWorkflows.map((wf) => {
              const isSelected = wf.id === selectedWorkflow?.id

              return (
                <div
                  key={wf.id}
                  onClick={() => setSelectedWorkflowId(wf.id)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer select-none space-y-3 ${
                    isSelected
                      ? 'bg-white border-[#3382F9] shadow-md ring-2 ring-[#3382F9]/20'
                      : 'bg-white/90 border-slate-200/80 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {wf.category}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          Updated {wf.updatedAt}
                        </span>
                      </div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {wf.name}
                      </h4>
                    </div>

                    {/* Toggle switch */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleToggleWorkflow(wf.id)
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        wf.active ? 'bg-[#3382F9]' : 'bg-slate-300'
                      }`}
                      role="switch"
                      aria-checked={wf.active}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          wf.active ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                    {wf.description}
                  </p>

                  {/* Micro stats footer */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                    <span className="text-slate-500">
                      <strong>{wf.enrolledCount.toLocaleString()}</strong> enrolled
                    </span>
                    <span className="text-emerald-700 font-bold flex items-center gap-1">
                      <PhoneCall className="w-3 h-3 text-emerald-600" />
                      {wf.callConversions} calls ({wf.conversionRate})
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right Column: Visual Flow Sequence Preview (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Visual Flow Sequence Preview
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Inspecting: <strong className="text-slate-900">{selectedWorkflow.name}</strong>
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full ${
                selectedWorkflow.active
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {selectedWorkflow.active ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Engine Armed
                </>
              ) : (
                'Workflow Paused'
              )}
            </span>
          </div>

          {/* Visual Sequence Card Canvas */}
          <div className="dispatch-card p-5 sm:p-6 space-y-5 bg-gradient-to-b from-white via-slate-50/50 to-white">
            {selectedWorkflow.steps.map((step, idx) => {
              const isLast = idx === selectedWorkflow.steps.length - 1

              return (
                <div key={step.id} className="relative space-y-3">
                  {/* Step Card */}
                  <div
                    className={`p-4 rounded-2xl border transition-all ${
                      step.type === 'trigger'
                        ? 'bg-[#EBF3FE] border-[#3382F9]/30 text-slate-900 shadow-xs'
                        : step.type === 'delay'
                        ? 'bg-amber-50/60 border-amber-200 text-slate-900'
                        : step.type === 'action'
                        ? 'bg-purple-50/50 border-purple-200 text-slate-900'
                        : 'bg-white border-slate-200 shadow-sm'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            step.type === 'trigger'
                              ? 'bg-[#3382F9] text-white shadow-xs'
                              : step.type === 'delay'
                              ? 'bg-[#F79009] text-white'
                              : step.type === 'action'
                              ? 'bg-purple-600 text-white'
                              : 'bg-slate-900 text-white'
                          }`}
                        >
                          {step.iconType === 'phone' && <PhoneCall className="w-4 h-4" />}
                          {step.iconType === 'mail' && <Mail className="w-4 h-4" />}
                          {step.iconType === 'clock' && <Clock className="w-4 h-4" />}
                          {step.iconType === 'fork' && <GitFork className="w-4 h-4" />}
                          {step.iconType === 'sparkles' && <Sparkles className="w-4 h-4" />}
                          {step.iconType === 'user' && <Users className="w-4 h-4" />}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Step 0{idx + 1} • {step.badge}
                            </span>
                          </div>
                          <h5 className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">
                            {step.title}
                          </h5>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {step.subtitle}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* If branch step, render Yes/No conditional outcome pills */}
                    {step.type === 'branch' && step.yesBranch && step.noBranch && (
                      <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Yes Path */}
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              {step.yesBranch.title}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                              {step.yesBranch.conversionRate}
                            </span>
                          </div>
                          <p className="text-[10px] text-emerald-700 leading-snug">
                            {step.yesBranch.action}
                          </p>
                        </div>

                        {/* No Path */}
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                              {step.noBranch.title}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-amber-700 bg-white px-2 py-0.5 rounded-full border border-amber-200">
                              {step.noBranch.dropoffRate}
                            </span>
                          </div>
                          <p className="text-[10px] text-amber-700 leading-snug">
                            {step.noBranch.action}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Flow Connector Arrow Down */}
                  {!isLast && (
                    <div className="flex items-center justify-center py-1">
                      <div className="flex flex-col items-center">
                        <div className="w-0.5 h-3 bg-slate-300" />
                        <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                          <ArrowDown className="w-3 h-3" />
                        </div>
                        <div className="w-0.5 h-3 bg-slate-300" />
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Live Activity Telemetry Stream */}
          <div className="dispatch-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                Live Automation Telemetry Stream
              </h4>
              <span className="text-[10px] font-mono text-slate-400">Real-time webhooks</span>
            </div>

            <div className="space-y-2">
              {recentActivityLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-2 h-2 rounded-full bg-[#3382F9] shrink-0" />
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 truncate block">
                        {log.lead}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate block">
                        {log.event}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${
                        log.status === 'converted'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {log.status}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {log.time}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Create New Workflow Modal */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 max-w-lg w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#3382F9] flex items-center justify-center">
                  <GitFork className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Create Marketing Automation</h3>
                  <p className="text-[11px] text-slate-500">Configure trigger, delay pacing, and phone CTA action</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateWorkflow} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-800 block">
                  Workflow Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. VIP Demo Inbound Phone Bridge"
                  value={newWfName}
                  onChange={(e) => setNewWfName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-[#3382F9]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Category</label>
                  <select
                    value={newWfCategory}
                    onChange={(e) => setNewWfCategory(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Inbound Response">Inbound Response</option>
                    <option value="Lead Capture">Lead Capture</option>
                    <option value="Warmup Ramp">Warmup Ramp</option>
                    <option value="Re-Engagement">Re-Engagement</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Trigger Condition</label>
                  <select
                    value={newWfTrigger}
                    onChange={(e) => setNewWfTrigger(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Inbound Phone Call Event">Inbound Phone Call Event</option>
                    <option value="New Lead Ingested from CSV">New Lead Ingested from CSV</option>
                    <option value="No Opens in 72 Hours">No Opens in 72 Hours</option>
                    <option value="Custom Webhook Signal">Custom Webhook Signal</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Buffer Delay Pacing</label>
                  <select
                    value={newWfDelay}
                    onChange={(e) => setNewWfDelay(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  >
                    <option value="Instant (0 seconds)">Instant (0 seconds)</option>
                    <option value="Wait 2 Minutes">Wait 2 Minutes</option>
                    <option value="Wait 15 Minutes">Wait 15 Minutes</option>
                    <option value="Wait 24 Hours">Wait 24 Hours</option>
                    <option value="Wait 72 Hours">Wait 72 Hours</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-800 block">Email Subject</label>
                  <input
                    type="text"
                    required
                    value={newWfSubject}
                    onChange={(e) => setNewWfSubject(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Include Direct Phone Callback CTA
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Embeds +1 (888) 492-7100 direct inbound phone button
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setNewWfPhoneCta(!newWfPhoneCta)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    newWfPhoneCta ? 'bg-[#3382F9]' : 'bg-slate-300'
                  }`}
                  role="switch"
                  aria-checked={newWfPhoneCta}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      newWfPhoneCta ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
                >
                  Create & Launch Flow
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
