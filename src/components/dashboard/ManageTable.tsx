'use client'

import React, { useState, useEffect, useMemo } from 'react'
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
  XCircle,
  MoreHorizontal,
  Mail,
  Flame,
  Pause,
  Play,
  Sliders,
  Send,
  RotateCcw,
  Loader2,
  X,
  Check,
  Filter,
} from 'lucide-react'

type Notice = { email: string; ok: boolean; message: string }

function emailDomain(email: string) {
  return email.split('@')[1] || ''
}

export function ManageTable() {
  const { mailboxes, setMailboxPaused, setMailboxDailyCap } = useCampaignStore()

  const [searchTerm, setSearchTerm] = useState('')
  const [domainFilter, setDomainFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  const [busyEmail, setBusyEmail] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const [capModalMailbox, setCapModalMailbox] = useState<MailboxStatus | null>(null)
  const [newCapInput, setNewCapInput] = useState<number>(20)
  const [capError, setCapError] = useState<string | null>(null)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 8000)
    return () => clearTimeout(timer)
  }, [notice])

  const domains = useMemo(
    () => Array.from(new Set(mailboxes.map((m) => emailDomain(m.email)))).sort(),
    [mailboxes]
  )

  const filteredMailboxes = mailboxes
    .filter((mb) => {
      const matchesSearch = mb.email.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesDomain = domainFilter === 'all' || emailDomain(mb.email) === domainFilter
      const matchesStatus =
        statusFilter === 'all' || (statusFilter === 'sending' ? mb.status !== 'paused' : mb.status === statusFilter)
      return matchesSearch && matchesDomain && matchesStatus
    })
    .sort((a, b) => Number(a.status === 'paused') - Number(b.status === 'paused') || a.email.localeCompare(b.email))

  const run = async (mb: MailboxStatus, fn: () => Promise<Notice>) => {
    setBusyEmail(mb.email)
    setNotice(null)
    try {
      setNotice(await fn())
    } catch (err) {
      setNotice({ email: mb.email, ok: false, message: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusyEmail(null)
    }
  }

  const handleToggleStatus = (mb: MailboxStatus) =>
    run(mb, async () => {
      const pausing = mb.status !== 'paused'
      if (
        pausing &&
        !confirm(`Pause ${mb.email}? It stops sending immediately, including for running campaigns.`)
      ) {
        return { email: mb.email, ok: true, message: 'Left unchanged.' }
      }
      await setMailboxPaused(mb.email, pausing)
      return { email: mb.email, ok: true, message: pausing ? 'Paused. It will not send until resumed.' : 'Resumed and sending again under its warmup cap.' }
    })

  const handleTestConnection = (mb: MailboxStatus) =>
    run(mb, async () => {
      const res = await fetch('/api/mailboxes/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: mb.email, action: 'test' }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(`SMTP login failed: ${body.error || `HTTP ${res.status}`}`)
      return { email: mb.email, ok: true, message: `SMTP login succeeded (${body.latencyMs} ms).` }
    })

  const handleSaveCap = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!capModalMailbox) return
    setCapError(null)
    const mb = capModalMailbox
    try {
      const saved = await setMailboxDailyCap(mb.email, Number(newCapInput))
      setCapModalMailbox(null)
      setNotice({
        email: mb.email,
        ok: true,
        message:
          saved !== Number(newCapInput)
            ? `Cap set to ${saved}/day (kept within the warmup range).`
            : `Cap set to ${saved}/day for today; the warmup job keeps adjusting it daily.`,
      })
    } catch (err) {
      setCapError(err instanceof Error ? err.message : String(err))
    }
  }

  const hasActiveFilters = searchTerm !== '' || domainFilter !== 'all' || statusFilter !== 'all'

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-4">
      {notice && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between shadow-xs ${
            notice.ok ? 'bg-emerald-50 border-emerald-200/90 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs">
            {notice.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>
              <span className="font-semibold font-mono">{notice.email}</span> — {notice.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded-md hover:bg-white/60 transition-colors"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Sending mailboxes</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Each mailbox sends up to its own warmup cap per day. Paused mailboxes never send.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search mailbox..."
              className="pl-8 text-xs bg-slate-50 border-slate-200 h-8 rounded-xl"
            />
          </div>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl h-8 px-2.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            aria-label="Filter by domain"
          >
            <option value="all">All domains</option>
            {domains.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl h-8 px-2.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="sending">Sending</option>
            <option value="paused">Paused</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('')
                setDomainFilter('all')
                setStatusFilter('all')
              }}
              className="text-[11px] text-slate-500 hover:text-slate-800 px-2 py-1 rounded-lg hover:bg-slate-100 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}

          <Badge variant="outline" className="text-[11px] bg-slate-50 text-slate-600 border-slate-200">
            {filteredMailboxes.length} of {mailboxes.length} mailboxes
          </Badge>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 overflow-x-auto">
        <Table className="min-w-[680px]">
          <TableHeader className="bg-slate-50/80">
            <TableRow className="border-b border-slate-200/80">
              <TableHead className="text-xs font-semibold text-slate-600">Mailbox</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Warmup</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Sent today</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600">Status</TableHead>
              <TableHead className="text-xs font-semibold text-slate-600 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredMailboxes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-10 text-xs text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <Filter className="w-5 h-5 text-slate-400" />
                    <span>{mailboxes.length === 0 ? 'No mailboxes yet.' : 'No mailboxes match these filters.'}</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredMailboxes.map((mb) => {
                const paused = mb.status === 'paused'
                const percentage = mb.dailyLimit > 0 ? Math.round((mb.sentToday / mb.dailyLimit) * 100) : 0
                const isBusy = busyEmail === mb.email

                return (
                  <TableRow key={mb.id} className={`hover:bg-slate-50/50 ${paused ? 'opacity-70' : ''}`}>
                    <TableCell className="font-mono text-xs font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>{mb.email}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">
                      <div className="flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>
                          {mb.rampDay ? `Day ${mb.rampDay}` : mb.warmupStage} · {mb.dailyLimit}/day
                          {mb.targetCap ? <span className="text-slate-400"> → {mb.targetCap}</span> : null}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {paused ? (
                        <span className="text-slate-400">—</span>
                      ) : (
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
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-medium ${
                          mb.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : mb.status === 'warming'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {mb.status === 'active' ? 'Active' : mb.status === 'warming' ? 'Warming' : 'Paused'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {isBusy ? (
                        <div className="flex items-center justify-end gap-1.5 text-[11px] text-indigo-600 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Working…</span>
                        </div>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <button
                                type="button"
                                className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                                aria-label={`Actions for ${mb.email}`}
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
                              Mailbox actions
                            </DropdownMenuLabel>
                            <DropdownMenuItem
                              onClick={() => handleToggleStatus(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              {paused ? (
                                <>
                                  <Play className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Resume sending</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Pause sending</span>
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setCapError(null)
                                setNewCapInput(mb.dailyLimit)
                                setCapModalMailbox(mb)
                              }}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Set today&apos;s cap</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleTestConnection(mb)}
                              className="cursor-pointer text-xs flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50"
                            >
                              <Send className="w-3.5 h-3.5 text-slate-500" />
                              <span>Test SMTP login</span>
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

      {capModalMailbox && (
        <Dialog open={true} onOpenChange={(open) => !open && setCapModalMailbox(null)}>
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
                    <DialogTitle className="text-sm sm:text-base font-bold text-slate-900">Set today&apos;s sending cap</DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 truncate max-w-xs font-mono">
                      {capModalMailbox.email}
                    </DialogDescription>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCapModalMailbox(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </DialogHeader>

            <form onSubmit={handleSaveCap} className="space-y-4 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">Sent today:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {capModalMailbox.sentToday} / {capModalMailbox.dailyLimit}
                </span>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="cap-input" className="text-xs font-semibold text-slate-700 block">
                  Emails per day
                </label>
                <Input
                  id="cap-input"
                  type="number"
                  min={10}
                  max={capModalMailbox.targetCap || 150}
                  value={newCapInput}
                  onChange={(e) => setNewCapInput(Number(e.target.value))}
                  className="text-xs bg-slate-50 border-slate-200 h-9 rounded-xl font-mono"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500">
                  Between 10 and {capModalMailbox.targetCap || 150}. The warmup job still raises it ~20% after each clean day and halves it
                  after a bounce spike. Cold mail from a new mailbox above ~50/day risks the domain&apos;s reputation.
                </p>
              </div>
              {capError && <p className="text-[11px] text-rose-700">{capError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCapModalMailbox(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save cap</span>
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  )
}
