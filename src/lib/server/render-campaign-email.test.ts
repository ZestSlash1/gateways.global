// Stub 'server-only' in the test runner before importing server modules
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('module')
  const origRequire = mod.prototype.require
  mod.prototype.require = function (path: string) {
    if (path === 'server-only') {
      return {}
    }
    return origRequire.apply(this, arguments)
  }
} catch {
  // Ignore
}

import { test } from 'node:test'
import assert from 'node:assert/strict'

test('renderCampaignEmail: carries a Feedback-ID next to the one-click unsubscribe headers', async () => {
  const { renderCampaignEmail } = await import('@/lib/server/blast-worker')
  const out = renderCampaignEmail({
    campaignId: 'fa1e684a-1234-5678-9abc-def012345678',
    subject: 'Hi {{first_name}}',
    bodyTemplate: 'Hello {{first_name}}\nUnsubscribe: {{UnsubscribeURL}}',
    recipientEmail: 'lead@example.com',
    mergeData: { first_name: 'Sam' },
    sendingMailbox: 'alex@getgatewaysglobal.net',
  })
  assert.equal(out.headers['Feedback-ID'], 'fa1e684a-123:alex:getgatewaysglobal.net:conduit')
  assert.ok(out.headers['List-Unsubscribe'], 'one-click unsubscribe header still present')
  assert.equal(out.subject, 'Hi Sam')
  assert.ok(!out.html.includes('/api/track/'), 'no tracking unless asked')
})

test('renderCampaignEmail: automatically provides fallback signature and sender_name if missing from mergeData', async () => {
  const { renderCampaignEmail } = await import('@/lib/server/blast-worker')
  const out = renderCampaignEmail({
    campaignId: 'fa1e684a-1234-5678-9abc-def012345678',
    subject: 'Quick question for {{company}}',
    bodyTemplate: 'Hi {{first_name}},\n\nHere is our pitch.\n\n{{signature}}',
    recipientEmail: 'lead@example.com',
    mergeData: { first_name: 'Jordan', company: 'Acme Inc' },
    sendingMailbox: 'sarah.connor@gateways.global',
  })
  assert.ok(out.html.includes('Sarah Connor'), 'Should auto-populate sender name in signature')
  assert.ok(out.html.includes('Best regards'), 'Should include signature greeting')
  assert.ok(!out.html.includes('{{signature}}'), 'Placeholder should be replaced')
})

test('getPersonaForMailbox: resolves display name and formatted signature from mailbox email', async () => {
  const { getPersonaForMailbox } = await import('@/lib/server/blast-worker')
  const persona = await getPersonaForMailbox('alex.mercer@gateways.global')
  assert.equal(persona.sender_name, 'Alex Mercer')
  assert.equal(persona.sender_first_name, 'Alex')
  assert.ok(persona.signature.includes('Alex Mercer'))
  assert.ok(persona.signature.includes('Best regards'))
})

test('ensurePersonaMergeData: enriches mergeData without overwriting explicitly set fields', async () => {
  const { ensurePersonaMergeData } = await import('@/lib/server/blast-worker')
  const enriched = await ensurePersonaMergeData(
    { first_name: 'John', sender_name: 'Custom Sender' },
    'alex.mercer@gateways.global'
  )
  assert.equal(enriched.first_name, 'John')
  assert.equal(enriched.sender_name, 'Custom Sender')
  assert.ok(enriched.signature.includes('Alex Mercer') || enriched.signature.includes('Best regards'))
})



test('renderCampaignEmail: auto-appends visible unsubscribe link in HTML and text when template omits {{UnsubscribeURL}}', async () => {
  const { renderCampaignEmail } = await import('@/lib/server/blast-worker')
  const out = renderCampaignEmail({
    campaignId: 'fa1e684a-1234-5678-9abc-def012345678',
    subject: 'Hi {{first_name}}',
    bodyTemplate: '<p>Hello {{first_name}}, wanted to connect briefly.</p>',
    recipientEmail: 'lead@example.com',
    mergeData: { first_name: 'Sam' },
    sendingMailbox: 'alex@getgatewaysglobal.net',
  })
  assert.match(out.html, /\/api\/unsubscribe\?/, 'HTML body should contain visible unsubscribe link')
  assert.match(out.html, />Unsubscribe<\/a>/i, 'HTML body should have visible Unsubscribe anchor')
  assert.match(out.text, /\/api\/unsubscribe\?/, 'Plain-text body should also contain unsubscribe URL')
})
