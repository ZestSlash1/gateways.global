import test from 'node:test'
import assert from 'node:assert/strict'
import { generatePersonaDraftReply } from './fleet-reply-alerts'

test('Fleet Reply Alerts: generatePersonaDraftReply', () => {
  const persona = {
    sender_name: 'Sarah Jenkins',
    sender_title: 'Business Development Representative',
    sender_email: 'sarah@getgatewaysglobal.com',
  }

  const draft = generatePersonaDraftReply(
    persona,
    'john.doe@acme.com',
    'Hi, could you send more information on your pricing?'
  )

  assert.ok(draft.includes('Hi John Doe,'))
  assert.ok(draft.includes('Sarah Jenkins'))
  assert.ok(draft.includes('Business Development Representative'))
  assert.ok(draft.includes('10-minute chat'))
})
