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
import { interpolateVariables } from '@/lib/blast-utils'
import type { FleetAgentWithMailbox } from './fleet-service'

test('prepareDistributionBody: wraps plain text in clean HTML and appends {{signature}}', async () => {
  const { prepareDistributionBody } = await import('./fleet-distribution')
  const plainText = `Hey,


I hope you're having a great week.

At Gateways Global, we specialize in high-deliverability cold infrastructure and autonomous outreach workflows tailored for scaling teams at.

I noticed a few areas where we could help streamline your setup to review potential optimizations (estimated savings of 200+ Monthyl).

To verify your request, your one-time passcode (OTP) is 507387.
Feel free to reach out at - +1 856 2468306 in case of any issue regarding checkout.`

  const prepared = prepareDistributionBody(plainText)

  assert.ok(prepared.includes('<!DOCTYPE html>') || prepared.includes('<p style='))
  assert.ok(prepared.includes('Hey,'))
  assert.ok(prepared.includes('{{signature}}'))
  assert.ok(prepared.includes('border-top: 1px solid #e2e8f0'))
})

test('prepareDistributionBody: appends signature block to HTML template missing a signature', async () => {
  const { prepareDistributionBody } = await import('./fleet-distribution')
  const html = `<p>Hello {{firstName}},</p><p>We can help scale your outreach.</p>`
  const prepared = prepareDistributionBody(html)

  assert.ok(prepared.includes('{{signature}}'))
  assert.ok(prepared.includes('border-top: 1px solid #e2e8f0'))
})

test('prepareDistributionBody: leaves template untouched if signature tag already exists', async () => {
  const { prepareDistributionBody } = await import('./fleet-distribution')
  const html = `<p>Hello {{firstName}},</p><p>{{signature}}</p>`
  const prepared = prepareDistributionBody(html)

  const count = (prepared.match(/\{\{\s*signature\s*\}\}/g) || []).length
  assert.equal(count, 1)
})

test('personaFields: populates sender_name, sender_title, signature, and sender_signature for a Dot', async () => {
  const { personaFields } = await import('./fleet-distribution')
  const agent: FleetAgentWithMailbox = {
    id: 'agent-1',
    dotId: 'dot-alex',
    mailboxId: 'mb-1',
    email: 'alex@gateways.global',
    displayName: 'Alex Mercer',
    title: 'Lead Outreach Architect',
    signatureHtml: undefined,
    isActive: true,
    sentToday: 5,
    dailyLimit: 50,
  }

  const fields = personaFields(agent, 'Checking in regarding infrastructure.')

  assert.equal(fields.sender_name, 'Alex Mercer')
  assert.equal(fields.sender_first_name, 'Alex')
  assert.equal(fields.sender_title, 'Lead Outreach Architect')
  assert.equal(fields.sender_email, 'alex@gateways.global')
  assert.ok(fields.signature.includes('Alex Mercer'))
  assert.ok(fields.signature.includes('Lead Outreach Architect'))
  assert.equal(fields.signature, fields.sender_signature)
})

test('Per-Dot interpolation: multiple Dots sign with their respective names and titles', async () => {
  const { prepareDistributionBody, personaFields } = await import('./fleet-distribution')
  const body = prepareDistributionBody(`Hi {{firstName}},\n\nHere is our offer for {{company}}.\n\nCheers,`)


  const dot1: FleetAgentWithMailbox = {
    id: 'agent-1',
    dotId: 'dot-1',
    mailboxId: 'mb-1',
    email: 'dot1@gateways.global',
    displayName: 'Dot One',
    title: 'Senior Specialist',
    signatureHtml: undefined,
    isActive: true,
    sentToday: 0,
    dailyLimit: 30,
  }

  const dot2: FleetAgentWithMailbox = {
    id: 'agent-2',
    dotId: 'dot-2',
    mailboxId: 'mb-2',
    email: 'dot2@gateways.global',
    displayName: 'Dot Two',
    title: 'Director of Growth',
    signatureHtml: undefined,
    isActive: true,
    sentToday: 0,
    dailyLimit: 30,
  }

  const rendered1 = interpolateVariables(body, {
    firstName: 'Charlie',
    company: 'Alpha Corp',
    ...personaFields(dot1, 'Fallback hook'),
  })
  assert.ok(rendered1.includes('Dot One'))
  assert.ok(rendered1.includes('Senior Specialist'))
  assert.ok(!rendered1.includes('Dot Two'))

  const rendered2 = interpolateVariables(body, {
    firstName: 'Charlie',
    company: 'Alpha Corp',
    ...personaFields(dot2, 'Fallback hook'),
  })
  assert.ok(rendered2.includes('Dot Two'))
  assert.ok(rendered2.includes('Director of Growth'))
  assert.ok(!rendered2.includes('Dot One'))
})
