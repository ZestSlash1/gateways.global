'use client'

import React, { useState, useMemo } from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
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
  DialogFooter,
} from '@/components/ui/dialog'
import {
  useLeadsStore,
  filterLeads,
  type Lead,
  type LeadStatus,
} from '@/lib/leads-store'
import {
  Search,
  Phone,
  Mail,
  MoreHorizontal,
  Edit2,
  Trash2,
  Send,
  CheckCircle2,
  AlertTriangle,
  Flame,
  UserX,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Building2,
  Check,
  X,
  Copy,
  SlidersHorizontal,
} from 'lucide-react'

export function SubscribersTableView() {
  const {
    leads,
    selectedLeadIds,
    activeSegment,
    searchQuery,
    segments,
    updateLead,
    deleteLead,
    deleteSelectedLeads,
    toggleSelectLead,
    selectAllLeads,
    clearSelection,
    setSearchQuery,
  } = useLeadsStore()

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  // Quick Test toast state
  const [quickTestNotice, setQuickTestNotice] = useState<string | null>(null)

  // Edit Lead Modal state
  const [editingLead, setEditingLead] = useState<Lead | null>(null)
  const [editFormData, setEditFormData] = useState<Partial<Lead>>({})

  // Delete single lead confirm modal
  const [deletingLeadId, setDeletingLeadId] = useState<string | null>(null)

  // Filtered leads
  const filtered = useMemo(() => {
    return filterLeads(leads, activeSegment, searchQuery, segments)
  }, [leads, activeSegment, searchQuery, segments])

  // Total pages
  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage))

  // Paginated slice
  const paginatedLeads = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage
    return filtered.slice(start, start + itemsPerPage)
  }, [filtered, currentPage, itemsPerPage])

  // Reset to page 1 on search or segment change
  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, activeSegment, itemsPerPage])

  // Handle select all toggle
  const isAllCurrentPageSelected =
    paginatedLeads.length > 0 &&
    paginatedLeads.every((lead) => selectedLeadIds.includes(lead.id))

  const handleToggleCurrentPage = () => {
    if (isAllCurrentPageSelected) {
      // Unselect current page
      paginatedLeads.forEach((l) => {
        if (selectedLeadIds.includes(l.id)) toggleSelectLead(l.id)
      })
    } else {
      // Select all current page
      paginatedLeads.forEach((l) => {
        if (!selectedLeadIds.includes(l.id)) toggleSelectLead(l.id)
      })
    }
  }

  // Quick Test Email action
  const handleSendQuickTest = (lead: Lead) => {
    setQuickTestNotice(`Synthetic test blast successfully queued to ${lead.email} via primary gateway.`)
    setTimeout(() => {
      setQuickTestNotice(null)
    }, 4500)
  }

  // Open Edit Modal
  const handleOpenEdit = (lead: Lead) => {
    setEditingLead(lead)
    setEditFormData({
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      phone: lead.phone,
      company: lead.company,
      status: lead.status,
      score: lead.score,
      tags: [...lead.tags],
    })
  }

  // Save Edit Lead
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingLead) return
    updateLead(editingLead.id, editFormData)
    setEditingLead(null)
  }

  // Confirm Single Delete
  const handleConfirmDelete = () => {
    if (deletingLeadId) {
      deleteLead(deletingLeadId)
      setDeletingLeadId(null)
    }
  }

  // Helper for status badge
  const renderStatusBadge = (status: LeadStatus) => {
    switch (status) {
      case 'callback-requested':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF4E6] text-[#D97706] border border-[#F79009]/20 shadow-xs">
            <Flame className="w-3 h-3 text-[#F79009] fill-[#F79009]" />
            Callback Hot
          </span>
        )
      case 'active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E8F8EE] text-[#2E8B57] border border-[#6DC786]/20 shadow-xs">
            <CheckCircle2 className="w-3 h-3 text-[#2E8B57]" />
            Verified Reach
          </span>
        )
      case 'bounced':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFE4E6] text-[#E11D48] border border-[#F43F5E]/20 shadow-xs">
            <AlertTriangle className="w-3 h-3 text-[#E11D48]" />
            Bounced
          </span>
        )
      case 'unsubscribed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 shadow-xs">
            <UserX className="w-3 h-3 text-slate-500" />
            Opted-Out
          </span>
        )
    }
  }

  // Helper for score visual meter
  const renderScoreMeter = (score: number) => {
    let bgColor = 'bg-[#6DC786]'
    let textColor = 'text-[#2E8B57]'
    let tier = 'High'

    if (score < 50) {
      bgColor = 'bg-[#E11D48]'
      textColor = 'text-[#E11D48]'
      tier = 'Risk'
    } else if (score < 80) {
      bgColor = 'bg-[#F79009]'
      textColor = 'text-[#D97706]'
      tier = 'Warm'
    }

    return (
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className={`text-xs font-bold font-mono ${textColor}`}>{score}</span>
            <span className="text-[10px] text-slate-400 font-medium">/ 100</span>
          </div>
          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-0.5">
            <div
              className={`h-full rounded-full ${bgColor} transition-all duration-300`}
              style={{ width: `${Math.min(100, Math.max(5, score))}%` }}
            />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="dispatch-card p-5 sm:p-6 space-y-4">
      {/* Quick Test Toast Alert */}
      {quickTestNotice && (
        <div className="p-3.5 rounded-2xl bg-[#E8F8EE] border border-[#6DC786]/30 text-[#2E8B57] flex items-center justify-between shadow-sm animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0" />
            <span className="text-xs font-medium">{quickTestNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setQuickTestNotice(null)}
            className="p-1 text-[#2E8B57] hover:bg-[#6DC786]/20 rounded-full transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Table Controls & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1">
        {/* Left: Search input */}
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search leads by name, email, phone, company, or tags..."
              className="w-full pl-9 pr-8 py-2 bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200/80 focus:border-[#3382F9] rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none transition-all shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Results counter & Per Page Selector */}
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500 font-medium">
            Showing <span className="font-bold text-slate-800">{filtered.length}</span>{' '}
            {filtered.length === 1 ? 'contact' : 'contacts'}
          </div>

          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
            <span className="text-xs text-slate-400">Rows:</span>
            <select
              value={itemsPerPage}
              onChange={(e) => setItemsPerPage(Number(e.target.value))}
              className="bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 rounded-lg px-2 py-1 focus:outline-none cursor-pointer"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
      </div>

      {/* Floating Bulk Actions Bar when Leads Selected */}
      {selectedLeadIds.length > 0 && (
        <div className="p-3 bg-[#0A041A] text-white rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xl animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 rounded-full bg-[#3382F9] text-white flex items-center justify-center text-xs font-bold">
              {selectedLeadIds.length}
            </div>
            <span className="text-xs font-semibold tracking-wide">
              {selectedLeadIds.length} {selectedLeadIds.length === 1 ? 'contact' : 'contacts'} selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQuickTestNotice(`Bulk test queue scheduled for ${selectedLeadIds.length} contacts.`)
                setTimeout(() => setQuickTestNotice(null), 4500)
              }}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Send className="w-3 h-3 text-[#3382F9]" />
              <span>Send Blast Test</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (confirm(`Permanently delete ${selectedLeadIds.length} selected contacts?`)) {
                  deleteSelectedLeads()
                }
              }}
              className="px-3 py-1.5 rounded-full bg-[#E11D48]/20 hover:bg-[#E11D48]/30 text-[#FDA4AF] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete Selected</span>
            </button>

            <button
              type="button"
              onClick={clearSelection}
              className="px-2.5 py-1.5 rounded-full text-slate-400 hover:text-white text-xs transition-colors"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main Table Container */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
        <Table className="min-w-[850px]">
          <TableHeader className="bg-slate-50/70 border-b border-slate-200/80">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  checked={isAllCurrentPageSelected}
                  onChange={handleToggleCurrentPage}
                  className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9] w-4 h-4 cursor-pointer"
                  aria-label="Select all contacts on this page"
                />
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Contact &amp; Account</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Phone / Quick Dial</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Status &amp; Verification</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Audience Tags</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Health Score</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3">Last Telemetry</TableHead>
              <TableHead className="text-right text-xs font-bold text-slate-700 py-3 pr-4">Actions</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {paginatedLeads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-12 text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <UserX className="w-8 h-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-600">No matching contacts found</p>
                    <p className="text-xs text-slate-400">
                      Try adjusting your search criteria or switch to another audience segment.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              paginatedLeads.map((lead) => {
                const isSelected = selectedLeadIds.includes(lead.id)
                return (
                  <TableRow
                    key={lead.id}
                    className={`transition-colors border-b border-slate-100 hover:bg-slate-50/70 ${
                      isSelected ? 'bg-[#EBF3FE]/40' : ''
                    }`}
                  >
                    {/* Checkbox */}
                    <TableCell className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectLead(lead.id)}
                        className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9] w-4 h-4 cursor-pointer"
                        aria-label={`Select ${lead.firstName} ${lead.lastName}`}
                      />
                    </TableCell>

                    {/* Lead Info: Name, Email, Company badge */}
                    <TableCell className="py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#0A041A] to-[#3382F9] p-[1.5px] shrink-0">
                          <div className="w-full h-full rounded-full bg-white flex items-center justify-center font-bold text-xs text-slate-800 uppercase">
                            {lead.firstName?.[0] || ''}
                            {lead.lastName?.[0] || ''}
                          </div>
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 hover:text-[#3382F9] transition-colors cursor-pointer">
                              {lead.firstName} {lead.lastName}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/60">
                              <Building2 className="w-2.5 h-2.5 text-slate-400" />
                              {lead.company}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                            <Mail className="w-2.5 h-2.5 text-slate-400" />
                            <span>{lead.email}</span>
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    {/* Phone Number with quick tel: click */}
                    <TableCell className="py-3">
                      <a
                        href={`tel:${lead.phone}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-[#EBF3FE] text-slate-700 hover:text-[#3382F9] text-xs font-semibold border border-slate-200/80 transition-colors group"
                        title="Click to dial via VoIP or tel link"
                      >
                        <Phone className="w-3 h-3 text-slate-400 group-hover:text-[#3382F9] transition-colors" />
                        <span className="font-mono">{lead.phone}</span>
                      </a>
                    </TableCell>

                    {/* Verification / Delivery status badges */}
                    <TableCell className="py-3">
                      {renderStatusBadge(lead.status)}
                    </TableCell>

                    {/* Tags pills */}
                    <TableCell className="py-3">
                      <div className="flex flex-wrap items-center gap-1 max-w-[220px]">
                        {lead.tags.slice(0, 3).map((tag, idx) => {
                          const isHot = tag.toLowerCase().includes('callback') || tag.toLowerCase().includes('hot')
                          const isEnterprise = tag.toLowerCase().includes('enterprise')
                          return (
                            <span
                              key={idx}
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                isHot
                                  ? 'bg-[#FEF4E6] text-[#D97706] border-[#F79009]/30'
                                  : isEnterprise
                                  ? 'bg-[#EBF3FE] text-[#3382F9] border-[#3382F9]/20'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {tag}
                            </span>
                          )
                        })}
                        {lead.tags.length > 3 && (
                          <span className="text-[10px] font-bold text-slate-400 px-1">
                            +{lead.tags.length - 3}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Health / Lead score meter */}
                    <TableCell className="py-3">
                      {renderScoreMeter(lead.score)}
                    </TableCell>

                    {/* Last Activity */}
                    <TableCell className="py-3 text-[11px] text-slate-500 font-medium whitespace-nowrap">
                      {lead.lastActivity}
                    </TableCell>

                    {/* Action Menu: Edit, Send Quick Test, Delete */}
                    <TableCell className="py-3 text-right pr-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors inline-flex items-center justify-center cursor-pointer"
                          aria-label={`Actions for ${lead.firstName} ${lead.lastName}`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </DropdownMenuTrigger>

                        <DropdownMenuContent align="end" className="w-48 p-1.5 rounded-2xl shadow-xl border-slate-200">
                          <DropdownMenuLabel className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1">
                            Lead Management
                          </DropdownMenuLabel>

                          <DropdownMenuItem
                            onClick={() => handleSendQuickTest(lead)}
                            className="text-xs font-semibold cursor-pointer rounded-xl px-2.5 py-1.5 text-slate-700 hover:text-[#3382F9] hover:bg-[#EBF3FE] flex items-center gap-2"
                          >
                            <Send className="w-3.5 h-3.5 text-[#3382F9]" />
                            <span>Send Quick Test</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => handleOpenEdit(lead)}
                            className="text-xs font-semibold cursor-pointer rounded-xl px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 flex items-center gap-2"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                            <span>Edit Contact</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => {
                              navigator.clipboard.writeText(`${lead.firstName} ${lead.lastName} <${lead.email}>, ${lead.phone}`)
                              setQuickTestNotice(`Copied contact details to clipboard.`)
                              setTimeout(() => setQuickTestNotice(null), 3000)
                            }}
                            className="text-xs font-semibold cursor-pointer rounded-xl px-2.5 py-1.5 text-slate-700 hover:text-slate-900 hover:bg-slate-100 flex items-center gap-2"
                          >
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                            <span>Copy Details</span>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator className="my-1 border-slate-100" />

                          <DropdownMenuItem
                            onClick={() => setDeletingLeadId(lead.id)}
                            className="text-xs font-semibold cursor-pointer rounded-xl px-2.5 py-1.5 text-[#E11D48] hover:bg-[#FFE4E6] flex items-center gap-2"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#E11D48]" />
                            <span>Delete Contact</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="text-xs text-slate-500">
          Showing page <span className="font-bold text-slate-800">{currentPage}</span> of{' '}
          <span className="font-bold text-slate-800">{totalPages}</span> ({filtered.length} total contacts)
        </div>

        <div className="flex items-center gap-1.5 self-end sm:self-auto">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Previous Page"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
            let pageNum = i + 1
            if (totalPages > 5 && currentPage > 3) {
              pageNum = currentPage - 2 + i
              if (pageNum > totalPages) pageNum = totalPages - (4 - i)
            }
            return (
              <button
                key={pageNum}
                type="button"
                onClick={() => setCurrentPage(pageNum)}
                className={`w-7 h-7 rounded-lg text-xs font-bold transition-colors ${
                  currentPage === pageNum
                    ? 'bg-[#0A041A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                {pageNum}
              </button>
            )
          })}

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Next Page"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Edit Lead Modal */}
      {editingLead && (
        <Dialog open={!!editingLead} onOpenChange={(open) => !open && setEditingLead(null)}>
          <DialogContent open={!!editingLead} className="sm:max-w-lg rounded-3xl p-6 space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3382F9]" />
                Edit Contact Details
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Update verified email, direct dial number, company, and deliverability status.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">First Name</label>
                  <input
                    type="text"
                    required
                    value={editFormData.firstName || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, firstName: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Last Name</label>
                  <input
                    type="text"
                    required
                    value={editFormData.lastName || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, lastName: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Email Address</label>
                  <input
                    type="email"
                    required
                    value={editFormData.email || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Phone Number (Direct)</label>
                  <input
                    type="text"
                    value={editFormData.phone || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Company</label>
                  <input
                    type="text"
                    value={editFormData.company || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, company: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Status</label>
                  <select
                    value={editFormData.status || 'active'}
                    onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value as LeadStatus })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none bg-white"
                  >
                    <option value="active">Verified (Active)</option>
                    <option value="callback-requested">Callback Ready (Hot)</option>
                    <option value="bounced">Bounced (Risk)</option>
                    <option value="unsubscribed">Opted-Out</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Lead Health Score (0-100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editFormData.score ?? 75}
                    onChange={(e) => setEditFormData({ ...editFormData, score: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Tags (comma-separated)</label>
                  <input
                    type="text"
                    value={editFormData.tags?.join(', ') || ''}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:border-[#3382F9] focus:outline-none"
                  />
                </div>
              </div>

              <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLead(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="dispatch-pill-dark px-5 py-2 text-xs font-semibold"
                >
                  Save Changes
                </button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Single Delete Confirm Dialog */}
      {deletingLeadId && (
        <Dialog open={!!deletingLeadId} onOpenChange={(open) => !open && setDeletingLeadId(null)}>
          <DialogContent open={!!deletingLeadId} className="sm:max-w-md rounded-3xl p-6 space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-[#E11D48]" />
                Confirm Contact Deletion
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Are you sure you want to remove this contact from your audience registry? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingLeadId(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-full hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2 text-xs font-semibold bg-[#E11D48] hover:bg-[#BE123C] text-white rounded-full transition-colors"
              >
                Delete Contact
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
