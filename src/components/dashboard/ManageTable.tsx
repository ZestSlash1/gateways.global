'use client'

import React, { useState, useEffect } from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { useCampaignStore, type MailboxStatus } from '@/lib/campaign-store'
import {
  Search,
  CheckCircle2,
  MoreHorizontal,
  Mail,
  Flame,
  ShieldCheck,
  Pause,
  Play,
  Sliders,
  Send,
  Trash2,
  RotateCcw,
  Loader2,
  X,
  Check,
  Filter,
} from 'lucide-react'

export function ManageTable() {
  const { mailboxes, updateMailboxStatus, updateMailboxDailyLimit, removeMailbox } =
    useCampaignStore()

  const [searchTerm, setSearchTerm] = useState('')
  const [providerFilter, setProviderFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // SMTP Testing State
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{
    id: string
    email: string
    message: string
  } | null>(null)

  // Adjust Daily Limit Modal State
  const [adjustModalMailbox, setAdjustModalMailbox] = useState<MailboxStatus | null>(null)
  const [newLimitInput, setNewLimitInput] = useState<number>(250)

  // Auto-clear test result toast after 5s
  useEffect(() => {
    if (testResult) {
      const timer = setTimeout(() => {
        setTestResult(null)
      }, 5000)
      return () => clearTimeout(timer)
    }
  }, [testResult])

  // Filtered mailboxes
  const filteredMailboxes = mailboxes.filter((mb) => {
    const matchesSearch =
      mb.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      mb.provider.toLowerCase().includes(searchTerm.toLowerCase())

    const matchesProvider =
      providerFilter === 'all' || mb.provider === providerFilter

    const matchesStatus =
      statusFilter === 'all' || mb.status === statusFilter

    return matchesSearch && matchesProvider && matchesStatus
  })

  // Handlers
  const handleToggleStatus = (mb: MailboxStatus) => {
    if (mb.status === 'paused') {
      updateMailboxStatus(mb.id, 'active')
    } else {
      updateMailboxStatus(mb.id, 'paused')
    }
  }

  const handleTestConnection = async (mb: MailboxStatus) => {
    setTestingId(mb.id)
    setTestResult(null)

    // Simulated SMTP / TLS handshake
    await new Promise((resolve) => setTimeout(resolve, 850))

    setTestingId(null)
    setTestResult({
      id: mb.id,
      email: mb.email,
      message: `Connected & Authenticated: TLS 1.3 handshake verified on ${mb.provider}`,
    })
  }

  const handleOpenAdjustLimit = (mb: MailboxStatus) => {
    setAdjustModalMailbox(mb)
    setNewLimitInput(mb.dailyLimit)
  }

  const handleSaveDailyLimit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!adjustModalMailbox) return
    const limit = Math.max(10, Math.min(5000, Number(newLimitInput) || 250))
    updateMailboxDailyLimit(adjustModalMailbox.id, limit)
    setAdjustModalMailbox(null)
  }

  const handleRemove = (mb: MailboxStatus) => {
    if (confirm(`Remove mailbox ${mb.email} from sending fleet?`)) {
      removeMailbox(mb.id)
      if (testResult?.id === mb.id) {
        setTestResult(null)
      }
    }
  }

  const hasActiveFilters =
    searchTerm !== '' || providerFilter !== 'all' || statusFilter !== 'all'

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-4">
      {/* Toast Banner for SMTP Test Confirmation */}
      {testResult && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/90 text-emerald-800 flex items-center justify-between shadow-xs transition-all">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-emerald-950 font-mono">{testResult.email}</span>{' '}
              — <span className="text-emerald-800">{testResult.message}</span>
            </div>
            <Badge
              variant="outline"
              className="text-[10px] bg-white text-emerald-700 border-emerald-300 font-semibold"
            >
              200 OK
            </Badge>
          </div>
          <button
            type="button"
            onClick={() => setTestResult(null)}
            className="p-1 rounded-md text-emerald-600 hover:text-emerald-900 hover:bg-emerald-100 transition-colors"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Table Header & Search/Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Mailbox Warmup &amp; Health Inventory
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Individual mailbox dispatch quotas, reputation scores, and throttling gates.
          </p>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Box */}
          <div className="relative w-48 sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search email or provider..."
              className="pl-8 text-xs bg-slate-50 border-slate-200 h-8 rounded-xl"
            />
          </div>

          {/* Provider Filter */}
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl h-8 px-2.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            aria-label="Filter by provider"
          >
            <option value="all">All Providers</option>
            <option value="Google Workspace">Google Workspace</option>
            <option value="Microsoft 365">Microsoft 365</option>
            <option value="Custom SMTP">Custom SMTP</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl h-8 px-2.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="warming">Warming</option>
            <option value="paused">Paused</option>
          </select>

          {/* Reset Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('')
                setProviderFilter('all')
                setStatusFilter('all')
              }}
              className="text-[11px] text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg hover:bg-slate-100 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}

          <Badge variant="outline" className="text-[11px] bg-slate-50 text-slate-600 border-slate-200">
            {filteredMailboxes.length} of {mailboxes.length} accounts
          </Badge>
        </div>
      </div>

      {/* Main Mailbox Table */}
      <div className="rounded-xl border border-slate-200/80 overflow-hidden">
        <Table className="min-w-[700px]">
          <TableHeader className="bg-slate-50/80">
            <TableRow className="border-b border-slate-200/80">
              <TableHead className="text-xs font-semibold text-slate-600">Mailbox Account</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Provider</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Warmup Stage</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Daily Quota Progress</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Health Score</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Status</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredMailboxes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <Filter className="w-5 h-5 text-slate-400" />
                    <span>No mailboxes match your search or filter criteria.</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredMailboxes.map((mb) => {
                const percentage = Math.round((mb.sentToday / mb.dailyLimit) * 100)
                const isTestingThis = testingId === mb.id
                const isTestedSuccess = testResult?.id === mb.id

                return (
                  <TableRow key={mb.id} className="hover:bg-slate-50/50">
                    <TableCell className="font-mono text-xs font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>{mb.email}</span>
                        {isTestedSuccess && (
                          <Badge
                            variant="outline"
                            className="text-[9px] px-1.5 py-0 h-4 bg-emerald-50 text-emerald-700 border-emerald-200 font-sans"
                          >
                            Verified
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-slate-50 border-slate-200 text-slate-700"
                      >
                        {mb.provider}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">
                      <div className="flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>{mb.warmupStage}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="space-y-1 w-36">
                        <div className="flex justify-between text-[11px] font-mono text-slate-600">
                          <span>{mb.sentToday}</span>
                          <span>/ {mb.dailyLimit}</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-indigo-600 h-full rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, percentage)}%` }}
                          />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs font-mono font-bold text-emerald-600">
                      <div className="flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{mb.healthScore}%</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-medium capitalize ${
                          mb.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : mb.status === 'warming'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {mb.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {isTestingThis ? (
                        <div className="flex items-center justify-end gap-1.5 text-[11px] text-indigo-600 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Testing...</span>
                        </div>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <button
                                type="button"
                                className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                                aria-label="Mailbox options"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            }
                          />
                          <DropdownMenuContent
                            align="end"
                            className="w-52 bg-white shadow-xl rounded-xl p-1 border border-slate-200 z-50"
                          >
                            <DropdownMenuLabel className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold px-2 py-1">
                              Mailbox Actions
                            </DropdownMenuLabel>

                            {/* Pause or Resume Warmup */}
                            <DropdownMenuItem
                              onClick={() => handleToggleStatus(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              {mb.status === 'paused' ? (
                                <>
                                  <Play className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Resume Warmup</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Pause Warmup</span>
                                </>
                              )}
                            </DropdownMenuItem>

                            {/* Adjust Daily Limit */}
                            <DropdownMenuItem
                              onClick={() => handleOpenAdjustLimit(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Adjust Daily Limit</span>
                            </DropdownMenuItem>

                            {/* Test SMTP Connection */}
                            <DropdownMenuItem
                              onClick={() => handleTestConnection(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              <Send className="w-3.5 h-3.5 text-slate-500" />
                              <span>Test SMTP Connection</span>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator className="my-1 border-slate-100" />

                            {/* Remove Mailbox */}
                            <DropdownMenuItem
                              onClick={() => handleRemove(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                              <span>Remove Mailbox</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Adjust Daily Limit Dialog Modal */}
      {adjustModalMailbox && (
        <Dialog open={true} onOpenChange={(open) => !open && setAdjustModalMailbox(null)}>
          <DialogContent
            showCloseButton={false}
            className="w-[90vw] sm:max-w-md p-6 glass border-white/60 shadow-2xl rounded-2xl bg-white/95 backdrop-blur-xl"
          >
            <DialogHeader className="space-y-2 pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Sliders className="w-4 h-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-sm sm:text-base font-bold text-slate-900">
                      Adjust Daily Dispatch Limit
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 truncate max-w-xs font-mono">
                      {adjustModalMailbox.email}
                    </DialogDescription>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustModalMailbox(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </DialogHeader>

            <form onSubmit={handleSaveDailyLimit} className="space-y-4 pt-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Current Progress Today:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {adjustModalMailbox.sentToday} / {adjustModalMailbox.dailyLimit} sent
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    New Daily Sending Limit
                  </label>
                  <Input
                    type="number"
                    min={10}
                    max={5000}
                    step={10}
                    value={newLimitInput}
                    onChange={(e) => setNewLimitInput(Number(e.target.value))}
                    className="text-xs bg-slate-50 border-slate-200 h-9 rounded-xl font-mono"
                    autoFocus
                  />
                  <p className="text-[11px] text-slate-500">
                    Recommended limit for {adjustModalMailbox.warmupStage} is between 150 and 500
                    emails/day to maintain 99%+ deliverability.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAdjustModalMailbox(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Update Limit</span>
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  )
}
