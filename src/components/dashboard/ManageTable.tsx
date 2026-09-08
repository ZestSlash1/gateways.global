'use client'

import React, { useState } from 'react'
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
import { useCampaignStore } from '@/lib/campaign-store'
import {
  Search,
  CheckCircle2,
  AlertCircle,
  MoreHorizontal,
  Mail,
  Flame,
  ShieldCheck,
} from 'lucide-react'

export function ManageTable() {
  const { mailboxes } = useCampaignStore()
  const [searchTerm, setSearchTerm] = useState('')

  const filteredMailboxes = mailboxes.filter((mb) =>
    mb.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    mb.provider.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <Card className="card-opaque p-6 rounded-2xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Mailbox Warmup & Health Inventory
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Individual mailbox dispatch quotas, reputation scores, and throttling gates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by email or provider..."
              className="pl-8 text-xs bg-slate-50 border-slate-200 h-8"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200/80 overflow-hidden">
        <Table>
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
            {filteredMailboxes.map((mb) => {
              const percentage = Math.round((mb.sentToday / mb.dailyLimit) * 100)

              return (
                <TableRow key={mb.id} className="hover:bg-slate-50/50">
                  <TableCell className="font-mono text-xs font-medium text-slate-900">
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{mb.email}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">
                    <Badge variant="outline" className="text-[10px] bg-slate-50 border-slate-200 text-slate-700">
                      {mb.provider}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-slate-700">
                    <div className="flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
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
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-mono font-bold text-emerald-600">
                    <div className="flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{mb.healthScore}%</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-medium ${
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
                    <button
                      className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                      aria-label="Options"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  )
}
