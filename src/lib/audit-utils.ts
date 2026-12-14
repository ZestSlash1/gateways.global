import type { AuditLogEntry } from './supabase'

/**
 * Categories of what the app actually writes to audit_log. The old tabs
 * (blasts / overrides / suppressions / rejections) matched actions nothing
 * writes, so they always read 0.
 */
export type AuditTabFilter = 'all' | 'warmup' | 'mailboxes' | 'reputation' | 'campaigns'

export function filterAuditByTab(entries: AuditLogEntry[], tab: AuditTabFilter): AuditLogEntry[] {
  if (tab === 'all') return entries

  return entries.filter((entry) => {
    const act = (entry.action || '').toLowerCase()
    switch (tab) {
      case 'warmup':
        // warmup_advance / _hold / _rollback (nightly job), warmup_step_back
        return act.startsWith('warmup_')
      case 'mailboxes':
        // mailbox_create / _pause / _resume / _cap_set, sending_domain_add
        return act.startsWith('mailbox_') || act.startsWith('sending_domain_')
      case 'reputation':
        // reputation_blocklisted / reputation_scan_incomplete (daily scan)
        return act.startsWith('reputation_')
      case 'campaigns':
        return act.startsWith('campaign_') || act.startsWith('leads_')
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
