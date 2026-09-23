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

  // Actions
  addLeads: (newLeads: Lead[]) => void
  updateLead: (id: string, partial: Partial<Lead>) => void
  deleteLead: (id: string) => void
  deleteSelectedLeads: (ids?: string[]) => void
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
    id: 'callback-priority',
    name: 'Callback Priority',
    description: 'Hot inbound leads requesting direct phone callbacks',
    badgeColor: '#F79009',
    iconType: 'phone',
    filterStatus: 'callback-requested',
  },
  {
    id: 'high-intent',
    name: 'High Intent',
    description: 'Key accounts with score >= 80 and enterprise signals',
    badgeColor: '#6DC786',
    iconType: 'flame',
    minScore: 80,
  },
  {
    id: 'warm-leads',
    name: 'Warm Leads',
    description: 'Active accounts demonstrating mid-funnel interest',
    badgeColor: '#8B5CF6',
    iconType: 'sparkles',
    minScore: 50,
  },
  {
    id: 'bounced-risk',
    name: 'Bounced / Risk',
    description: 'Hard bounces, invalid inboxes, or unsubscribed leads',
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

  addLeads: (newLeads) => {
    set((state) => {
      // Deduplicate by email
      const existingEmails = new Set(state.leads.map((l) => l.email.toLowerCase()))
      const freshLeads = newLeads.filter((l) => !existingEmails.has(l.email.toLowerCase()))
      if (isSupabaseConfigured && freshLeads.length > 0) {
        void insertLeadRows(freshLeads.map(leadToRow))
      }
      return {
        leads: [...freshLeads, ...state.leads],
      }
    })
  },

  updateLead: (id, partial) => {
    set((state) => ({
      leads: state.leads.map((lead) =>
        lead.id === id ? { ...lead, ...partial } : lead
      ),
    }))
    if (isSupabaseConfigured) {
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
      if (Object.keys(dbPartial).length > 0) {
        void updateLeadRow(id, dbPartial)
      }
    }
  },

  deleteLead: (id) => {
    set((state) => ({
      leads: state.leads.filter((lead) => lead.id !== id),
      selectedLeadIds: state.selectedLeadIds.filter((selId) => selId !== id),
    }))
    if (isSupabaseConfigured) {
      void deleteLeadRows([id])
    }
  },

  deleteSelectedLeads: (ids) => {
    set((state) => {
      const targets = new Set(ids || state.selectedLeadIds)
      if (isSupabaseConfigured && targets.size > 0) {
        void deleteLeadRows([...targets])
      }
      return {
        leads: state.leads.filter((lead) => !targets.has(lead.id)),
        selectedLeadIds: state.selectedLeadIds.filter((id) => !targets.has(id)),
      }
    })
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
      set({ leads: rows.map(rowToLead) })
    } catch (err) {
      // Keep what's shown rather than replacing it with a partial list.
      console.error('[leads] Failed to load all leads:', err)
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

    if (activeSegment === 'callback-priority') {
      list = list.filter(
        (l) =>
          l.status === 'callback-requested' ||
          l.tags.some((t) => t.toLowerCase().includes('callback'))
      )
    } else if (activeSegment === 'high-intent') {
      list = list.filter(
        (l) =>
          l.score >= 80 ||
          l.tags.some(
            (t) =>
              t.toLowerCase().includes('intent') ||
              t.toLowerCase().includes('enterprise')
          )
      )
    } else if (activeSegment === 'warm-leads') {
      list = list.filter(
        (l) =>
          (l.score >= 50 && l.score < 80) ||
          l.tags.some(
            (t) =>
              t.toLowerCase().includes('warm') ||
              t.toLowerCase().includes('saas') ||
              t.toLowerCase().includes('fintech')
          )
      )
    } else if (activeSegment === 'bounced-risk') {
      list = list.filter(
        (l) =>
          l.status === 'bounced' ||
          l.status === 'unsubscribed' ||
          l.score < 40 ||
          l.tags.some((t) => t.toLowerCase().includes('risk') || t.toLowerCase().includes('bounce'))
      )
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
