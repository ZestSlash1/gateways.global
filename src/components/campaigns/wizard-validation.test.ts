import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateAudienceStep,
  validateMessageStep,
  validateMailboxStep,
  calculateFleetCapacity,
  calculateDeliverabilityConfidence,
  simulateMessagePreview,
  resolveSendableLeads,
  leadEmailOf,
  clampLeadRange,
  selectLeadRange,
  ALL_LEADS,
} from './wizard-helpers'

test('validateAudienceStep validates campaign name and parsed leads', () => {
  assert.equal(validateAudienceStep('', 10).isValid, false)
  assert.equal(validateAudienceStep('   ', 10).isValid, false)
  assert.equal(validateAudienceStep('Q4 Enterprise', 0).isValid, false)
  assert.equal(validateAudienceStep('Q4 Enterprise', 5).isValid, true)
})

test('validateMessageStep validates subject and body', () => {
  assert.equal(validateMessageStep('', 'Body text').isValid, false)
  assert.equal(validateMessageStep('Subject', '').isValid, false)
  assert.equal(validateMessageStep('Subject', '   ').isValid, false)
  assert.equal(validateMessageStep('Touching base', 'Hi {{firstName}}').isValid, true)
})

test('validateMailboxStep checks mailbox selection and delay boundaries', () => {
  assert.equal(validateMailboxStep([], 20, 45).isValid, false)
  assert.equal(validateMailboxStep(['alex@gateways.global'], 50, 20).isValid, false)
  assert.equal(validateMailboxStep(['alex@gateways.global'], -1, 30).isValid, false)
  assert.equal(validateMailboxStep(['alex@gateways.global'], 20, 45).isValid, true)
})

test('calculateFleetCapacity sums daily limits and detects capacity deficit', () => {
  const mailboxes = [
    { email: 'a@gateways.global', dailyLimit: 250, healthScore: 99.0 },
    { email: 'b@gateways.global', dailyLimit: 150, healthScore: 97.5 },
    { email: 'c@gateways.global', dailyLimit: 500, healthScore: 99.5 },
  ]
  const selected = ['a@gateways.global', 'c@gateways.global']
  const result = calculateFleetCapacity(mailboxes, selected, 800)

  assert.equal(result.totalCapacity, 750)
  assert.equal(result.isExceeded, true)
  assert.equal(result.deficit, 50)

  const resultUnder = calculateFleetCapacity(mailboxes, selected, 500)
  assert.equal(resultUnder.totalCapacity, 750)
  assert.equal(resultUnder.isExceeded, false)
  assert.equal(resultUnder.deficit, 0)
})

test('calculateDeliverabilityConfidence computes weighted score based on mailboxes, spintax, and delays', () => {
  const mailboxes = [
    { email: 'alex@gateways.global', healthScore: 99.2 },
    { email: 'sarah@gateways.global', healthScore: 98.8 },
  ]

  // Optimal setup: healthy mailboxes, spintax in subject, safe delays >= 15s
  const scoreOptimal = calculateDeliverabilityConfidence({
    mailboxes,
    selectedEmails: ['alex@gateways.global', 'sarah@gateways.global'],
    subject: '{Quick question|Touching base}',
    body: 'Hello {{firstName}},\n\nOpt out reply stop.',
    minDelay: 20,
    maxDelay: 45,
  })

  assert.ok(scoreOptimal.score >= 95, `Expected high score, got ${scoreOptimal.score}`)
  assert.equal(scoreOptimal.status, 'Optimal')

  // Poor setup: low health mailboxes or very fast jitter (< 10s), no spintax
  const scoreRisky = calculateDeliverabilityConfidence({
    mailboxes: [{ email: 'poor@gateways.global', healthScore: 82.0 }],
    selectedEmails: ['poor@gateways.global'],
    subject: 'Buy now!!!',
    body: 'click here',
    minDelay: 2,
    maxDelay: 5,
  })

  assert.ok(scoreRisky.score < 90, `Expected lower score, got ${scoreRisky.score}`)
  assert.notEqual(scoreRisky.status, 'Optimal')
})

test('simulateMessagePreview spins spintax and interpolates lead data', () => {
  const subject = '{Hello|Hi} {{company}}'
  const body = 'Dear {{firstName|friend}}, greetings from {sender|us}.'
  const lead = { firstName: 'Taylor', company: 'Linear' }

  const preview = simulateMessagePreview(subject, body, lead)
  assert.ok(preview.subject === 'Hello Linear' || preview.subject === 'Hi Linear')
  assert.ok(preview.body.includes('Taylor'))
})

test('resolveSendableLeads strictly includes deliverable leads and conditionally includes risky leads', () => {
  const contacts = [
    { email: 'safe@test.com', status: 'deliverable' },
    { email: 'catchall@test.com', status: 'risky' },
    { email: 'dead@test.com', status: 'undeliverable' },
    { email: 'nomx@test.com', status: 'no-mail-server' },
    { email: 'bad@', status: 'invalid-syntax' },
  ]

  // Default: exclude risky to guarantee zero bounces
  const defaultResult = resolveSendableLeads(contacts, false)
  assert.deepEqual(defaultResult.sendableEmails, ['safe@test.com'])
  assert.equal(defaultResult.deliverableCount, 1)
  assert.equal(defaultResult.riskyCount, 1)
  assert.equal(defaultResult.undeliverableCount, 3)

  // With risky included by operator override
  const withRisky = resolveSendableLeads(contacts, true)
  assert.deepEqual(withRisky.sendableEmails, ['safe@test.com', 'catchall@test.com'])
})


test('leadEmailOf reads the email column, or the first value that looks like an address', () => {
  assert.equal(leadEmailOf({ email: ' Alex@Acme.io ' }), 'alex@acme.io')
  assert.equal(leadEmailOf({ name: 'Kim', mail: 'kim@att.net' }), 'kim@att.net')
  assert.equal(leadEmailOf({ name: 'nobody' }), '')
})

test('clampLeadRange keeps the range inside the list', () => {
  assert.deepEqual(clampLeadRange(ALL_LEADS, 21_648), { from: 1, to: 21_648 })
  assert.deepEqual(clampLeadRange({ from: 2000, to: 11_300 }, 21_648), { from: 2000, to: 11_300 })
  assert.deepEqual(clampLeadRange({ from: 0, to: 1000 }, 21_648), { from: 1, to: 1000 })
  assert.deepEqual(clampLeadRange({ from: 500, to: 50_000 }, 1000), { from: 500, to: 1000 })
  assert.deepEqual(clampLeadRange({ from: 900, to: 100 }, 1000), { from: 900, to: 900 })
  assert.deepEqual(clampLeadRange(ALL_LEADS, 0), { from: 1, to: 0 })
})

test('selectLeadRange keeps only sendable addresses in the chosen rows', () => {
  const leads = Array.from({ length: 10 }, (_, i) => ({ email: `lead${i + 1}@example.com` }))
  // lead3 was excluded by the checks (suppressed, no MX...).
  const sendable = leads.map((l) => l.email).filter((e) => e !== 'lead3@example.com')

  assert.deepEqual(selectLeadRange(leads, sendable, { from: 2, to: 4 }), ['lead2@example.com', 'lead4@example.com'])
  assert.equal(selectLeadRange(leads, sendable, ALL_LEADS).length, 9)
  assert.deepEqual(selectLeadRange(leads, sendable, { from: 10, to: null }), ['lead10@example.com'])
  assert.deepEqual(selectLeadRange([], sendable, ALL_LEADS), [])
})
