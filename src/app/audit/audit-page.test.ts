import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterAuditByTab,
  searchAuditLog,
  escapeCsvField,
  exportAuditLogToCsv,
} from '@/lib/audit-utils'
import type { AuditLogEntry } from '@/lib/supabase'

const sampleEntries: AuditLogEntry[] = [
  {
    id: 'audit-1',
    actor: 'admin@gateways.global',
    action: 'blast_start',
    campaign_id: 'camp-q3-enterprise',
    created_at: '2026-09-10T10:00:00Z',
    detail: {
      domain: 'gateways.global',
      requested: 500,
      allowed: 500,
      blocked: 0,
    },
  },
  {
    id: 'audit-2',
    actor: 'system',
    action: 'blast_start_rejected',
    campaign_id: 'camp-surge',
    created_at: '2026-09-10T11:30:00Z',
    detail: {
      domain: 'gateways.global',
      requested: 3000,
      allowed: 500,
      blocked: 2500,
      reason: 'Ramp cap exceeded for today',
    },
  },
  {
    id: 'audit-3',
    actor: 'compliance-officer@gateways.global',
    action: 'ramp_override',
    campaign_id: null,
    created_at: '2026-09-11T09:15:00Z',
    detail: {
      domain: 'gateways.global',
      originalCap: 500,
      overriddenCap: 2500,
      rampDay: 4,
    },
  },
  {
    id: 'audit-4',
    actor: 'bouncer@gateways.global',
    action: 'suppression_added',
    campaign_id: 'camp-q3-enterprise',
    created_at: '2026-09-11T12:00:00Z',
    detail: {
      domain: 'gateways.global',
      email: 'complaint@victim.com',
      reason: 'complaint',
    },
  },
  {
    id: 'audit-5',
    actor: 'operator@gateways.global',
    action: 'campaign_created',
    campaign_id: 'camp-q4-launch',
    created_at: '2026-09-12T08:00:00Z',
    detail: {
      domain: 'gateways.global',
      name: 'Q4 Launch Campaign',
      leadCount: 1200,
    },
  },
  {
    id: 'audit-6',
    actor: 'system',
    action: 'blast_pause',
    campaign_id: 'camp-q3-enterprise',
    created_at: '2026-09-12T08:30:00Z',
    detail: {
      domain: 'gateways.global',
      action: 'pause',
    },
  },
]

test('Audit Log filtering: tabs match the actions the app writes', () => {
  // The actions present in the live audit_log / written by the code.
  const written: AuditLogEntry[] = [
    'warmup_advance',
    'warmup_hold',
    'warmup_rollback',
    'warmup_step_back',
    'mailbox_create',
    'mailbox_pause',
    'mailbox_cap_set',
    'sending_domain_add',
    'reputation_blocklisted',
    'reputation_scan_incomplete',
    'campaign_created_callback_studio',
    'leads_preflight_audit',
  ].map((action, i) => ({ id: `a${i}`, actor: 'system', action }))

  assert.equal(filterAuditByTab(written, 'all').length, 12)
  const actions = (tab: Parameters<typeof filterAuditByTab>[1]) =>
    filterAuditByTab(written, tab).map((e) => e.action)
  assert.deepEqual(actions('warmup'), ['warmup_advance', 'warmup_hold', 'warmup_rollback', 'warmup_step_back'])
  assert.deepEqual(actions('mailboxes'), ['mailbox_create', 'mailbox_pause', 'mailbox_cap_set', 'sending_domain_add'])
  assert.deepEqual(actions('reputation'), ['reputation_blocklisted', 'reputation_scan_incomplete'])
  assert.deepEqual(actions('campaigns'), ['campaign_created_callback_studio', 'leads_preflight_audit'])
})

test('Audit Log search: matches actor, action, campaign ID, and nested detail properties', () => {
  // Search by actor
  const byActor = searchAuditLog(sampleEntries, 'compliance-officer')
  assert.equal(byActor.length, 1)
  assert.equal(byActor[0].id, 'audit-3')

  // Search by campaign ID
  const byCampaign = searchAuditLog(sampleEntries, 'camp-q3-enterprise')
  assert.equal(byCampaign.length, 3) // audit-1, audit-4, audit-6

  // Search by action
  const byAction = searchAuditLog(sampleEntries, 'campaign_created')
  assert.equal(byAction.length, 1)
  assert.equal(byAction[0].id, 'audit-5')

  // Search by keyword inside detail JSON (e.g. 'victim.com' or 'exceeded')
  const byDetailEmail = searchAuditLog(sampleEntries, 'victim.com')
  assert.equal(byDetailEmail.length, 1)
  assert.equal(byDetailEmail[0].id, 'audit-4')

  const byDetailReason = searchAuditLog(sampleEntries, 'exceeded')
  assert.equal(byDetailReason.length, 1)
  assert.equal(byDetailReason[0].id, 'audit-2')

  // Empty search query returns all entries
  assert.equal(searchAuditLog(sampleEntries, '').length, 6)
  assert.equal(searchAuditLog(sampleEntries, '   ').length, 6)

  // Non-matching query returns empty array
  assert.equal(searchAuditLog(sampleEntries, 'non-existent-xyz').length, 0)
})

test('Audit Log CSV export: correctly escapes quotes, formats columns, and serializes payloads', () => {
  // Test escaping helper
  assert.equal(escapeCsvField('hello, "world"'), '"hello, ""world"""')
  assert.equal(escapeCsvField(1234), '"1234"')
  assert.equal(escapeCsvField(null), '""')
  assert.equal(escapeCsvField(undefined), '""')

  // Test full CSV generation
  const csv = exportAuditLogToCsv(sampleEntries)
  const lines = csv.split('\r\n')

  // Header verification
  assert.equal(
    lines[0],
    '"Timestamp","Actor","Action","Campaign ID","Detail Summary","Raw Detail JSON"'
  )

  // 1 header + 6 data rows
  assert.equal(lines.length, 7)

  // Row 1 verification
  assert.ok(lines[1].includes('"admin@gateways.global"'))
  assert.ok(lines[1].includes('"blast_start"'))
  assert.ok(lines[1].includes('"camp-q3-enterprise"'))
  assert.ok(lines[1].includes('requested: 500'))

  // Row 2 verification (rejection with reason)
  assert.ok(lines[2].includes('"blast_start_rejected"'))
  assert.ok(lines[2].includes('Ramp cap exceeded for today'))

  // Row 4 verification (suppression with email)
  assert.ok(lines[4].includes('complaint@victim.com'))
})

test('Audit Log formatter: handles malformed or null details gracefully without crashing', () => {
  const edgeCaseEntries: AuditLogEntry[] = [
    {
      actor: 'system',
      action: 'unknown_action',
      detail: null,
    },
    {
      actor: 'unknown',
      action: 'empty_detail',
      detail: {},
    },
    {
      actor: '',
      action: '',
    },
  ]

  // Filter should not crash
  assert.equal(filterAuditByTab(edgeCaseEntries, 'all').length, 3)
  assert.equal(filterAuditByTab(edgeCaseEntries, 'warmup').length, 0)

  // Search should not crash
  assert.equal(searchAuditLog(edgeCaseEntries, 'test').length, 0)

  // CSV export should produce valid rows without crashing
  const csv = exportAuditLogToCsv(edgeCaseEntries)
  const lines = csv.split('\r\n')
  assert.equal(lines.length, 4) // 1 header + 3 rows
})