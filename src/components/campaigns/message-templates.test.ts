import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchMessageTemplates,
  insertMessageTemplate,
  deleteMessageTemplate,
  type MessageTemplate,
} from '@/lib/supabase'
import { simulateMessagePreview } from './wizard-helpers'

test('message-templates: a new domain has no canned templates, only ones the operator saved', async () => {
  const domain = `test-empty-${Date.now()}.com`

  const fetched = await fetchMessageTemplates(domain)
  assert.equal(fetched.length, 0)
})

test('message-templates: inserting a new template writes with domain scoping', async () => {
  const domain = `test-custom-${Date.now()}.org`
  const newTemplate = {
    domain,
    name: 'Custom Cold Inbound Follow-up',
    subject: '{Quick check|Following up} on {{company}} pipeline',
    body_template: 'Hi {{firstName|there}},\n\nWanted to circle back on our discussion regarding {{company}} infrastructure.\n\nBest,\nAlex',
  }

  const res = await insertMessageTemplate(newTemplate)
  assert.ok(res.data)
  assert.equal(res.data?.domain, domain)
  assert.equal(res.data?.name, 'Custom Cold Inbound Follow-up')
  assert.ok(res.data?.id)

  const list = await fetchMessageTemplates(domain)
  const found = list.find((t) => t.name === 'Custom Cold Inbound Follow-up')
  assert.ok(found)
  assert.equal(found?.subject, '{Quick check|Following up} on {{company}} pipeline')
  assert.equal(found?.domain, domain)
})

test('message-templates: deleting a template removes it from the list', async () => {
  const domain = `test-delete-${Date.now()}.com`
  const newTemplate = {
    domain,
    name: 'Temporary Promotion Copy',
    subject: 'Flash Deal for {{company}}',
    body_template: 'Hello {{firstName}}, special offer here.',
  }

  const created = await insertMessageTemplate(newTemplate)
  assert.ok(created.data?.id)
  const templateId = created.data.id

  // Verify template is present
  const beforeDelete = await fetchMessageTemplates(domain)
  assert.ok(beforeDelete.some((t) => t.id === templateId))

  // Delete template
  const delRes = await deleteMessageTemplate(templateId)
  assert.equal(delRes.ok, true)

  // Verify template is removed
  const afterDelete = await fetchMessageTemplates(domain)
  assert.equal(afterDelete.some((t) => t.id === templateId), false)
})

test('message-templates: template loading populates subject and body cleanly and simulates preview', () => {
  const template: MessageTemplate = {
    id: 'tmpl-sample-1',
    domain: 'gateways.global',
    name: 'Executive Enterprise Outreach',
    subject: '{Quick question|Touching base regarding} {{company}} deliverability',
    body_template: 'Hi {{firstName|there}},\n\nNoticed {{company}} is scaling outreach infrastructure. We route through gateways.global to ensure 99%+ inbox placement.\n\nBest,\nAlex',
  }

  let currentSubject = ''
  let currentBody = ''

  // Simulate user selecting this template in Step 2
  const handleLoadTemplate = (t: MessageTemplate) => {
    currentSubject = t.subject
    currentBody = t.body_template
  }

  handleLoadTemplate(template)

  assert.equal(currentSubject, template.subject)
  assert.equal(currentBody, template.body_template)

  // Simulate Spintax and variable preview calculation immediately after load
  const sampleLead = {
    firstName: 'Sarah',
    company: 'Acme Corp',
    email: 'sarah@acme.com',
  }

  const preview = simulateMessagePreview(currentSubject, currentBody, sampleLead)
  assert.ok(
    preview.subject === 'Quick question Acme Corp deliverability' ||
    preview.subject === 'Touching base regarding Acme Corp deliverability'
  )
  assert.ok(preview.body.includes('Hi Sarah,'))
  assert.ok(preview.body.includes('Acme Corp is scaling outreach infrastructure.'))
})
