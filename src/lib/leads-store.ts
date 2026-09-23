import { create } from 'zustand'
import {
  fetchLeads,
  insertLeadRows,
  updateLeadRow,
  deleteLeadRows,
  isSupabaseConfigured,
  type LeadRow,
} from './supabase'

export type LeadStatus = 'active' | 'unsubscribed' | 'bounced' | 'callback-requested'

export interface Lead {
  id: string
  email: string
  firstName: string
  lastName: string
  company: string
  phone: string
  status: LeadStatus
  tags: string[]
  score: number
  lastActivity: string
  customFields: Record<string, string>
}

export interface Segment {
  id: string
  name: string
  description?: string
  badgeColor?: string
  iconType?: 'users' | 'phone' | 'flame' | 'sparkles' | 'alert'
  filterTag?: string
  filterStatus?: LeadStatus
  minScore?: number
}

export interface LeadsState {
  leads: Lead[]
  selectedLeadIds: string[]
  activeSegment: string
  searchQuery: string
  segments: Segment[]

  /** True once the leads table has been read successfully. */
  loaded: boolean
  /** Why the last load failed (the list shown is then what was loaded before). */
  loadError: string | null

  // Writes go to the leads table and resolve only once it answered; on
  // failure they reload from the table and throw, so the list never shows a
  // change that wasn't saved.
  /** Inserts leads whose email isn't in the table yet; existing leads are left as they are. */
  addLeads: (newLeads: Lead[]) => Promise<{ inserted: number; skipped: number }>
  updateLead: (id: string, partial: Partial<Lead>) => Promise<void>
  deleteLead: (id: string) => Promise<void>
  deleteSelectedLeads: (ids?: string[]) => Promise<void>
  toggleSelectLead: (id: string) => void
  selectAllLeads: (select: boolean) => void
  clearSelection: () => void
  setActiveSegment: (segmentId: string) => void
  setSearchQuery: (query: string) => void
  addSegment: (segment: Segment) => void
  exportLeadsCsv: () => void
  loadRealData: () => Promise<void>
}

// Leads aren't yet multi-tenant in the UI, so scope to the single deployed domain.
const LEADS_DOMAIN = 'gateways.global'

function leadToRow(lead: Lead): Omit<LeadRow, 'updated_at'> {
  return {
    id: lead.id,
    domain: LEADS_DOMAIN,
    email: lead.email,
    first_name: lead.firstName,
    last_name: lead.lastName,
    company: lead.company,
    phone: lead.phone,
    status: lead.status,
    tags: lead.tags,
    score: lead.score,
    custom_fields: lead.customFields,
  }
}

function rowToLead(row: LeadRow): Lead {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    company: row.company,
    phone: row.phone,
    status: row.status,
    tags: row.tags || [],
    score: row.score,
    lastActivity: row.updated_at || '',
    customFields: row.custom_fields || {},
  }
}

export const initialSegments: Segment[] = [
  {
    id: 'all',
    name: 'All Contacts',
    description: 'Total active reach and contacts directory',
    badgeColor: '#3382F9',
    iconType: 'users',
  },
  {
    id: 'active',
    name: 'Active',
    description: 'Status active (suppressed addresses are still skipped at send time)',
    badgeColor: '#6DC786',
    iconType: 'flame',
    filterStatus: 'active',
  },
  {
    id: 'callback-priority',
    name: 'Callback Requested',
    description: 'Marked by hand as wanting a call; these are not emailed',
    badgeColor: '#F79009',
    iconType: 'phone',
    filterStatus: 'callback-requested',
  },
  {
    id: 'bounced-risk',
    name: 'Bounced / Unsubscribed',
    description: 'Lead status set to bounced or unsubscribed',
    badgeColor: '#E11D48',
    iconType: 'alert',
  },
]

export const initialLeads: Lead[] = []

export function exportLeadsToCsv(leads: Lead[], filename = 'dispatch-leads-export.csv') {
  if (typeof window === 'undefined') return

  const headers = [
    'ID',
    'First Name',
    'Last Name',
    'Email',
    'Phone',
    'Company',
    'Status',
    'Score',
    'Tags',
    'Last Activity',
  ]

  const rows = leads.map((l) => [
    l.id,
    l.firstName,
    l.lastName,
    l.email,
    l.phone,
    l.company,
    l.status,
    l.score.toString(),
    l.tags.join('; '),
    l.lastActivity,
  ])

  const csvContent = [
    headers.map((h) => `"${h}"`).join(','),
    ...rows.map((row) =>
      row.map((val) => `"${(val || '').replace(/"/g, '""')}"`).join(',')
    ),
  ].join('\r\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export const useLeadsStore = create<LeadsState>((set, get) => ({
  leads: initialLeads,
  selectedLeadIds: [],
  activeSegment: 'all',
  searchQuery: '',
  segments: initialSegments,

  loaded: false,
  loadError: null,

  addLeads: async (newLeads) => {
    const seen = new Set<string>()
    const unique = newLeads.filter((l) => {
      const key = l.email.trim().toLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    const { count, error } = await insertLeadRows(unique.map(leadToRow))
    await get().loadRealData()
    if (error) throw new Error(`Saving leads failed: ${error.message || error}`)
    return { inserted: count, skipped: newLeads.length - count }
  },

  updateLead: async (id, partial) => {
    const dbPartial: Record<string, unknown> = {}
    if (partial.email !== undefined) dbPartial.email = partial.email
    if (partial.firstName !== undefined) dbPartial.first_name = partial.firstName
    if (partial.lastName !== undefined) dbPartial.last_name = partial.lastName
    if (partial.company !== undefined) dbPartial.company = partial.company
    if (partial.phone !== undefined) dbPartial.phone = partial.phone
    if (partial.status !== undefined) dbPartial.status = partial.status
    if (partial.tags !== undefined) dbPartial.tags = partial.tags
    if (partial.score !== undefined) dbPartial.score = partial.score
    if (partial.customFields !== undefined) dbPartial.custom_fields = partial.customFields
    if (Object.keys(dbPartial).length === 0) return
    const { ok } = await updateLeadRow(id, dbPartial)
    if (!ok) {
      await get().loadRealData()
      throw new Error('Saving the contact failed; the list shows what is stored.')
    }
    set((state) => ({
      leads: state.leads.map((lead) => (lead.id === id ? { ...lead, ...partial } : lead)),
    }))
  },

  deleteLead: async (id) => {
    await get().deleteSelectedLeads([id])
  },

  deleteSelectedLeads: async (ids) => {
    const targets = new Set(ids || get().selectedLeadIds)
    if (targets.size === 0) return
    const { ok } = await deleteLeadRows([...targets])
    if (!ok) {
      await get().loadRealData()
      throw new Error('Deleting failed; the list shows what is stored.')
    }
    set((state) => ({
      leads: state.leads.filter((lead) => !targets.has(lead.id)),
      selectedLeadIds: state.selectedLeadIds.filter((id) => !targets.has(id)),
    }))
  },

  toggleSelectLead: (id) => {
    set((state) => {
      const exists = state.selectedLeadIds.includes(id)
      return {
        selectedLeadIds: exists
          ? state.selectedLeadIds.filter((selId) => selId !== id)
          : [...state.selectedLeadIds, id],
      }
    })
  },

  selectAllLeads: (select) => {
    set((state) => {
      if (!select) return { selectedLeadIds: [] }
      // Select all currently filtered leads
      return {
        selectedLeadIds: state.leads.map((l) => l.id),
      }
    })
  },

  clearSelection: () => {
    set({ selectedLeadIds: [] })
  },

  setActiveSegment: (segmentId) => {
    set({ activeSegment: segmentId })
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query })
  },

  addSegment: (newSegment) => {
    set((state) => ({
      segments: [...state.segments, newSegment],
      activeSegment: newSegment.id,
    }))
  },

  exportLeadsCsv: () => {
    const { leads, activeSegment, searchQuery, segments } = get()
    // Export filtered leads or all
    const filtered = filterLeads(leads, activeSegment, searchQuery, segments)
    const timestamp = new Date().toISOString().slice(0, 10)
    exportLeadsToCsv(filtered, `dispatch-leads-${activeSegment}-${timestamp}.csv`)
  },

  loadRealData: async () => {
    // Without a configured Supabase instance, keep the demo/mock leads so
    // local dev still looks populated.
    if (!isSupabaseConfigured) return

    try {
      const rows = await fetchLeads(LEADS_DOMAIN)
      // Sync even when empty — a real "no leads yet" beats stale mock leads.
      set({ leads: rows.map(rowToLead), loaded: true, loadError: null })
    } catch (err) {
      // Keep what's shown rather than replacing it with a partial list.
      console.error('[leads] Failed to load all leads:', err)
      set({ loadError: err instanceof Error ? err.message : String(err) })
    }
  },
}))

export function filterLeads(
  leads: Lead[],
  activeSegment: string,
  searchQuery: string,
  segments: Segment[] = initialSegments
): Lead[] {
  let list = [...leads]

  // Filter by segment
  if (activeSegment !== 'all') {
    const segment = segments.find((s) => s.id === activeSegment)

    if (activeSegment === 'bounced-risk') {
      list = list.filter((l) => l.status === 'bounced' || l.status === 'unsubscribed')
    } else if (segment) {
      if (segment.filterStatus) {
        list = list.filter((l) => l.status === segment.filterStatus)
      }
      if (segment.minScore !== undefined) {
        list = list.filter((l) => l.score >= segment.minScore!)
      }
      if (segment.filterTag) {
        list = list.filter((l) =>
          l.tags.some((t) => t.toLowerCase() === segment.filterTag?.toLowerCase())
        )
      }
    }
  }

  // Filter by search query
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim()
    list = list.filter((l) => {
      const fullName = `${l.firstName} ${l.lastName}`.toLowerCase()
      const email = l.email.toLowerCase()
      const company = l.company.toLowerCase()
      const phone = l.phone.toLowerCase()
      const tags = l.tags.join(' ').toLowerCase()
      return (
        fullName.includes(q) ||
        email.includes(q) ||
        company.includes(q) ||
        phone.includes(q) ||
        tags.includes(q)
      )
    })
  }

  return list
}
