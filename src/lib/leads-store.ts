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

export const initialLeads: Lead[] = [
  {
    id: 'lead-01',
    email: 'sarah.connor@datadoghq.com',
    firstName: 'Sarah',
    lastName: 'Connor',
    company: 'Datadog',
    phone: '+1 (415) 890-2134',
    status: 'callback-requested',
    tags: ['Enterprise', 'Callback-Hot', 'DevOps'],
    score: 96,
    lastActivity: '3m ago',
    customFields: { title: 'Director of Infrastructure', source: 'Q3 Enterprise Blast', ltv: '$64,000' },
  },
  {
    id: 'lead-02',
    email: 'marcus.vance@stripe.com',
    firstName: 'Marcus',
    lastName: 'Vance',
    company: 'Stripe',
    phone: '+1 (650) 419-8821',
    status: 'callback-requested',
    tags: ['Fintech', 'Callback-Hot', 'High-Intent'],
    score: 98,
    lastActivity: '7m ago',
    customFields: { title: 'Head of Billing Operations', source: 'Fintech Outbound Ramp', ltv: '$120,000' },
  },
  {
    id: 'lead-03',
    email: 'elena.rostova@snowflake.com',
    firstName: 'Elena',
    lastName: 'Rostova',
    company: 'Snowflake',
    phone: '+1 (408) 552-3091',
    status: 'active',
    tags: ['Enterprise', 'SaaS', 'High-Intent'],
    score: 92,
    lastActivity: '18m ago',
    customFields: { title: 'VP Growth & Partnerships', source: 'Cold Email Ramp Day 4', ltv: '$85,000' },
  },
  {
    id: 'lead-04',
    email: 'alex.chen@linear.app',
    firstName: 'Alex',
    lastName: 'Chen',
    company: 'Linear',
    phone: '+1 (415) 302-8472',
    status: 'active',
    tags: ['SaaS', 'High-Intent', 'Design-Led'],
    score: 89,
    lastActivity: '42m ago',
    customFields: { title: 'Lead Product Architect', source: 'SaaS Founders Blast', ltv: '$36,000' },
  },
  {
    id: 'lead-05',
    email: 'david.kim@ramp.com',
    firstName: 'David',
    lastName: 'Kim',
    company: 'Ramp',
    phone: '+1 (212) 674-9011',
    status: 'callback-requested',
    tags: ['Fintech', 'Callback-Hot', 'Enterprise'],
    score: 94,
    lastActivity: '1h ago',
    customFields: { title: 'Head of Spend Management Tech', source: 'Direct Inbound SMS', ltv: '$95,000' },
  },
  {
    id: 'lead-06',
    email: 'claire.dubois@figma.com',
    firstName: 'Claire',
    lastName: 'Dubois',
    company: 'Figma',
    phone: '+1 (415) 782-9904',
    status: 'active',
    tags: ['Enterprise', 'Design-Led', 'Warm'],
    score: 78,
    lastActivity: '2h ago',
    customFields: { title: 'Principal Design Technologist', source: 'Creative Tech Blast', ltv: '$42,000' },
  },
  {
    id: 'lead-07',
    email: 'nathan.drake@vercel.com',
    firstName: 'Nathan',
    lastName: 'Drake',
    company: 'Vercel',
    phone: '+1 (415) 901-4432',
    status: 'active',
    tags: ['SaaS', 'DevOps', 'High-Intent'],
    score: 91,
    lastActivity: '3h ago',
    customFields: { title: 'Edge Infrastructure Lead', source: 'Next.js Partner List', ltv: '$75,000' },
  },
  {
    id: 'lead-08',
    email: 'sophia.martinez@brex.com',
    firstName: 'Sophia',
    lastName: 'Martinez',
    company: 'Brex',
    phone: '+1 (415) 629-1083',
    status: 'callback-requested',
    tags: ['Fintech', 'Callback-Hot'],
    score: 95,
    lastActivity: '4h ago',
    customFields: { title: 'Director of Risk Solutions', source: 'Executive Outreach', ltv: '$88,000' },
  },
  {
    id: 'lead-09',
    email: 'thomas.wright@supabase.com',
    firstName: 'Thomas',
    lastName: 'Wright',
    company: 'Supabase',
    phone: '+1 (650) 934-2109',
    status: 'active',
    tags: ['SaaS', 'OpenSource', 'Warm'],
    score: 76,
    lastActivity: '5h ago',
    customFields: { title: 'Growth Engineering Lead', source: 'Database Dev Series', ltv: '$30,000' },
  },
  {
    id: 'lead-10',
    email: 'amara.okafor@cloudflare.com',
    firstName: 'Amara',
    lastName: 'Okafor',
    company: 'Cloudflare',
    phone: '+1 (415) 809-5512',
    status: 'active',
    tags: ['Enterprise', 'Security', 'High-Intent'],
    score: 88,
    lastActivity: '6h ago',
    customFields: { title: 'VP Network Deliverability', source: 'Enterprise Security Ramp', ltv: '$110,000' },
  },
  {
    id: 'lead-11',
    email: 'liam.gallagher@retool.com',
    firstName: 'Liam',
    lastName: 'Gallagher',
    company: 'Retool',
    phone: '+1 (415) 743-1823',
    status: 'active',
    tags: ['SaaS', 'Warm', 'Fintech'],
    score: 72,
    lastActivity: '8h ago',
    customFields: { title: 'Developer Relations Manager', source: 'Internal Tools Webinar', ltv: '$28,000' },
  },
  {
    id: 'lead-12',
    email: 'zoe.kravitz@openai.com',
    firstName: 'Zoe',
    lastName: 'Kravitz',
    company: 'OpenAI',
    phone: '+1 (415) 991-6677',
    status: 'callback-requested',
    tags: ['AI/ML', 'Enterprise', 'Callback-Hot'],
    score: 97,
    lastActivity: '9h ago',
    customFields: { title: 'Compute Partnership Lead', source: 'AI Frontier Round', ltv: '$150,000' },
  },
  {
    id: 'lead-13',
    email: 'victor.hugo@gitlab.com',
    firstName: 'Victor',
    lastName: 'Hugo',
    company: 'GitLab',
    phone: '+1 (415) 332-9014',
    status: 'bounced',
    tags: ['Bounced', 'High-Risk', 'Enterprise'],
    score: 22,
    lastActivity: '12h ago',
    customFields: { title: 'DevSecOps Architect', source: 'DevOps Cold Outreach', reason: '550 User mailbox quota exceeded' },
  },
  {
    id: 'lead-14',
    email: 'priya.patel@hashicorp.com',
    firstName: 'Priya',
    lastName: 'Patel',
    company: 'HashiCorp',
    phone: '+1 (408) 892-1144',
    status: 'active',
    tags: ['Enterprise', 'DevOps', 'Warm'],
    score: 69,
    lastActivity: '14h ago',
    customFields: { title: 'Senior Cloud Consultant', source: 'Terraform Ecosystem', ltv: '$45,000' },
  },
  {
    id: 'lead-15',
    email: 'lucas.silva@nubank.com.br',
    firstName: 'Lucas',
    lastName: 'Silva',
    company: 'Nubank',
    phone: '+55 11 98412-3301',
    status: 'callback-requested',
    tags: ['Fintech', 'Enterprise', 'Callback-Hot'],
    score: 93,
    lastActivity: '18h ago',
    customFields: { title: 'Head of Customer Telemetry', source: 'LATAM Growth Campaign', ltv: '$90,000' },
  },
  {
    id: 'lead-16',
    email: 'maya.angelou@notion.so',
    firstName: 'Maya',
    lastName: 'Angelou',
    company: 'Notion',
    phone: '+1 (415) 441-2098',
    status: 'active',
    tags: ['SaaS', 'Productivity', 'Warm'],
    score: 74,
    lastActivity: 'Yesterday',
    customFields: { title: 'Director of Workspace Partnerships', source: 'Collaborative Tools List', ltv: '$38,000' },
  },
  {
    id: 'lead-17',
    email: 'kevin.ohearn@crowdstrike.com',
    firstName: 'Kevin',
    lastName: "O'Hearn",
    company: 'CrowdStrike',
    phone: '+1 (512) 803-9122',
    status: 'active',
    tags: ['Enterprise', 'Security', 'High-Intent'],
    score: 87,
    lastActivity: 'Yesterday',
    customFields: { title: 'Director of Threat Telemetry', source: 'SecOps Cold Pipeline', ltv: '$105,000' },
  },
  {
    id: 'lead-18',
    email: 'isabella.rossi@monzo.com',
    firstName: 'Isabella',
    lastName: 'Rossi',
    company: 'Monzo Bank',
    phone: '+44 20 7946 0912',
    status: 'callback-requested',
    tags: ['Fintech', 'Callback-Hot'],
    score: 91,
    lastActivity: 'Yesterday',
    customFields: { title: 'Product Operations Lead', source: 'UK Challenger Banks', ltv: '$68,000' },
  },
  {
    id: 'lead-19',
    email: 'andre.becker@postman.com',
    firstName: 'Andre',
    lastName: 'Becker',
    company: 'Postman',
    phone: '+1 (415) 501-8392',
    status: 'unsubscribed',
    tags: ['Opt-Out', 'SaaS'],
    score: 18,
    lastActivity: 'Yesterday',
    customFields: { title: 'API Ecosystem Manager', source: 'API Tools Blast', reason: 'User requested unsubscribe' },
  },
  {
    id: 'lead-20',
    email: 'charlotte.webb@klarna.com',
    firstName: 'Charlotte',
    lastName: 'Webb',
    company: 'Klarna',
    phone: '+46 8 123 4567',
    status: 'active',
    tags: ['Fintech', 'Warm', 'E-commerce'],
    score: 71,
    lastActivity: '2d ago',
    customFields: { title: 'Merchant Outreach Strategist', source: 'BNPL Sector Scan', ltv: '$54,000' },
  },
  {
    id: 'lead-21',
    email: 'felix.baum@elastic.co',
    firstName: 'Felix',
    lastName: 'Baum',
    company: 'Elastic',
    phone: '+1 (650) 772-9104',
    status: 'active',
    tags: ['Enterprise', 'Search/AI', 'Warm'],
    score: 68,
    lastActivity: '2d ago',
    customFields: { title: 'Search Analytics Lead', source: 'Observability Round 2', ltv: '$48,000' },
  },
  {
    id: 'lead-22',
    email: 'hannah.schmidt@personio.de',
    firstName: 'Hannah',
    lastName: 'Schmidt',
    company: 'Personio',
    phone: '+49 89 1234 5678',
    status: 'active',
    tags: ['SaaS', 'HRTech', 'Warm'],
    score: 65,
    lastActivity: '2d ago',
    customFields: { title: 'Head of Enterprise Sales Ops', source: 'EU Unicorns Outreach', ltv: '$40,000' },
  },
  {
    id: 'lead-23',
    email: 'tariq.mansoor@talabat.com',
    firstName: 'Tariq',
    lastName: 'Mansoor',
    company: 'Talabat',
    phone: '+971 4 312 9900',
    status: 'callback-requested',
    tags: ['E-commerce', 'Callback-Hot', 'Enterprise'],
    score: 92,
    lastActivity: '3d ago',
    customFields: { title: 'VP Logistics & Delivery Comms', source: 'MENA Tech Reach', ltv: '$82,000' },
  },
  {
    id: 'lead-24',
    email: 'olivia.bennett@gusto.com',
    firstName: 'Olivia',
    lastName: 'Bennett',
    company: 'Gusto',
    phone: '+1 (415) 819-2041',
    status: 'active',
    tags: ['Fintech', 'SaaS', 'High-Intent'],
    score: 86,
    lastActivity: '3d ago',
    customFields: { title: 'Payroll Compliance Director', source: 'Fintech Outbound Ramp', ltv: '$62,000' },
  },
  {
    id: 'lead-25',
    email: 'bogus.invalid@inactiveserver99.io',
    firstName: 'John',
    lastName: 'Doe',
    company: 'Inactive Corp',
    phone: '+1 (800) 555-0199',
    status: 'bounced',
    tags: ['Bounced', 'High-Risk', 'Invalid MX'],
    score: 12,
    lastActivity: '3d ago',
    customFields: { title: 'Unknown', source: 'Legacy Scraping List', reason: '550 MX host not found' },
  },
  {
    id: 'lead-26',
    email: 'daniel.larusso@mural.co',
    firstName: 'Daniel',
    lastName: 'LaRusso',
    company: 'Mural',
    phone: '+1 (415) 604-3321',
    status: 'active',
    tags: ['SaaS', 'Design-Led', 'Warm'],
    score: 63,
    lastActivity: '4d ago',
    customFields: { title: 'Visual Collaboration Strategist', source: 'Remote Work Tech List', ltv: '$32,000' },
  },
  {
    id: 'lead-27',
    email: 'serena.williams@loom.com',
    firstName: 'Serena',
    lastName: 'Williams',
    company: 'Loom',
    phone: '+1 (415) 912-8840',
    status: 'active',
    tags: ['SaaS', 'Video/AI', 'High-Intent'],
    score: 84,
    lastActivity: '4d ago',
    customFields: { title: 'Customer Experience Executive', source: 'Async Video Outreach', ltv: '$52,000' },
  },
  {
    id: 'lead-28',
    email: 'gabriel.santos@picpay.com',
    firstName: 'Gabriel',
    lastName: 'Santos',
    company: 'PicPay',
    phone: '+55 27 3041-5500',
    status: 'callback-requested',
    tags: ['Fintech', 'Callback-Hot'],
    score: 90,
    lastActivity: '5d ago',
    customFields: { title: 'Lead Inbound Architect', source: 'LATAM Mobile Banking', ltv: '$70,000' },
  },
]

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

    const rows = await fetchLeads(LEADS_DOMAIN)
    // Sync even when empty — a real "no leads yet" beats stale mock leads.
    set({ leads: rows.map(rowToLead) })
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
