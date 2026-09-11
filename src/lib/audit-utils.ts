import type { AuditLogEntry } from './supabase'

export type AuditTabFilter = 'all' | 'blasts' | 'overrides' | 'suppressions' | 'rejections'

/**
 * Filter audit log entries by category tab
 */
export function filterAuditByTab(entries: AuditLogEntry[], tab: AuditTabFilter): AuditLogEntry[] {
  if (tab === 'all') return entries

  return entries.filter((entry) => {
    const act = (entry.action || '').toLowerCase()
    switch (tab) {
      case 'blasts':
        // Blasts includes start, pause, resume, cancel, but not rejected
        return act.startsWith('blast_') && !act.includes('rejected')
      case 'overrides':
        return act.includes('override')
      case 'suppressions':
        return act.includes('suppression')
      case 'rejections':
        return act.includes('reject') || act.includes('block')
      default:
        return true
    }
  })
}

/**
 * Search audit log entries by query string across actor, action, campaign_id, and detail JSON contents
 */
export function searchAuditLog(entries: AuditLogEntry[], query: string): AuditLogEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries

  return entries.filter((entry) => {
    // Check actor
    if (entry.actor && entry.actor.toLowerCase().includes(q)) return true
    // Check action
    if (entry.action && entry.action.toLowerCase().includes(q)) return true
    // Check campaign_id
    if (entry.campaign_id && entry.campaign_id.toLowerCase().includes(q)) return true
    // Check detail values
    if (entry.detail && typeof entry.detail === 'object') {
      try {
        const detailStr = JSON.stringify(entry.detail).toLowerCase()
        if (detailStr.includes(q)) return true
      } catch {
        // ignore stringify errors
      }
    }
    return false
  })
}

/**
 * Format CSV rows escaping quotes and commas correctly
 */
export function escapeCsvField(val: unknown): string {
  if (val === null || val === undefined) return '""'
  let str = ''
  if (typeof val === 'object') {
    str = JSON.stringify(val)
  } else {
    str = String(val)
  }
  return `"${str.replace(/"/g, '""')}"`
}

/**
 * Generate CSV string from audit log entries
 */
export function exportAuditLogToCsv(entries: AuditLogEntry[]): string {
  const headers = ['Timestamp', 'Actor', 'Action', 'Campaign ID', 'Detail Summary', 'Raw Detail JSON']

  const rows = entries.map((e) => {
    const timestamp = e.created_at || ''
    const actor = e.actor || ''
    const action = e.action || ''
    const campaignId = e.campaign_id || ''

    // Summary snippet from detail
    let summary = ''
    if (e.detail) {
      const parts: string[] = []
      if (e.detail.domain) parts.push(`domain: ${e.detail.domain}`)
      if (e.detail.requested !== undefined) parts.push(`requested: ${e.detail.requested}`)
      if (e.detail.allowed !== undefined) parts.push(`allowed: ${e.detail.allowed}`)
      if (e.detail.blocked !== undefined) parts.push(`blocked: ${e.detail.blocked}`)
      if (e.detail.overriddenCap !== undefined) parts.push(`cap: ${e.detail.overriddenCap}`)
      if (e.detail.reason) parts.push(`reason: ${e.detail.reason}`)
      if (e.detail.email) parts.push(`email: ${e.detail.email}`)
      summary = parts.join(' | ') || JSON.stringify(e.detail)
    }

    const rawJson = e.detail ? JSON.stringify(e.detail) : ''

    return [
      escapeCsvField(timestamp),
      escapeCsvField(actor),
      escapeCsvField(action),
      escapeCsvField(campaignId),
      escapeCsvField(summary),
      escapeCsvField(rawJson),
    ].join(',')
  })

  return [headers.map((h) => `"${h}"`).join(','), ...rows].join('\r\n')
}
