import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchSuppressionList,
  insertSuppressionItem,
  fetchDomainSettings,
  upsertDomainSettings,
  fetchAuditLog,
  insertAuditLog,
  fetchMessageTemplates,
  insertMessageTemplate,
  type SuppressionItem,
  type DomainSettings,
  type AuditLogEntry,
  type MessageTemplate,
} from './supabase'

test('Supabase offline helpers: suppression list in-memory fallback', async () => {
  const domain = 'test-domain.com'
  const item: SuppressionItem = {
    domain,
    email: 'bounced@example.com',
    reason: 'hard_bounce',
  }
  const inserted = await insertSuppressionItem(item)
  assert.ok(inserted.data)
  assert.equal(inserted.data?.email, 'bounced@example.com')
  assert.equal(inserted.data?.reason, 'hard_bounce')

  const list = await fetchSuppressionList(domain)
  assert.equal(list.length, 1)
  assert.equal(list[0].email, 'bounced@example.com')
})

test('Supabase offline helpers: domain settings in-memory fallback', async () => {
  const domain = 'custom-brand.org'
  // No settings saved yet: nothing is invented (the footer must not carry a
  // made-up business name or mailing address).
  const initial = await fetchDomainSettings(domain)
  assert.equal(initial, null)

  const updated: DomainSettings = {
    domain,
    business_name: 'Custom Corp',
    mailing_address: '123 Main St',
    unsubscribe_url: 'https://custom-brand.org/unsub',
  }
  const upsertRes = await upsertDomainSettings(updated)
  assert.equal(upsertRes.data?.business_name, 'Custom Corp')

  const fetched = await fetchDomainSettings(domain)
  assert.equal(fetched?.business_name, 'Custom Corp')
})

test('Supabase offline helpers: audit log in-memory fallback', async () => {
  const entry: AuditLogEntry = {
    actor: 'operator@gateways.global',
    action: 'campaign_resumed',
    campaign_id: 'camp-123',
    detail: { reason: 'manual trigger' },
  }
  const inserted = await insertAuditLog(entry)
  assert.ok(inserted.data)
  assert.equal(inserted.data?.action, 'campaign_resumed')

  const logs = await fetchAuditLog({ campaignId: 'camp-123' })
  assert.ok(logs.length >= 1)
  assert.equal(logs[0].action, 'campaign_resumed')
})

test('Supabase offline helpers: message templates in-memory fallback', async () => {
  const domain = 'templ-domain.com'
  const tmpl: MessageTemplate = {
    domain,
    name: 'Intro Pitch',
    subject: 'Hello from us',
    body_template: 'Hi {{firstName}}',
  }
  const inserted = await insertMessageTemplate(tmpl)
  assert.ok(inserted.data)
  assert.equal(inserted.data?.name, 'Intro Pitch')

  const templates = await fetchMessageTemplates(domain)
  assert.equal(templates.length, 1)
  assert.equal(templates[0].subject, 'Hello from us')
})
