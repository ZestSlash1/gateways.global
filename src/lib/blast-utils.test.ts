import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCsvLeads,
  parseCsvRows,
  resolveSpintax,
  interpolateVariables,
  extractVariables,
  isValidEmail,
} from './blast-utils'

test('isValidEmail validates emails correctly', () => {
  assert.equal(isValidEmail('alex@gateways.global'), true)
  assert.equal(isValidEmail('john.doe+campaign@domain.co.uk'), true)
  assert.equal(isValidEmail('invalid-email'), false)
  assert.equal(isValidEmail('missing@tld'), false)
  assert.equal(isValidEmail('@nodomain.com'), false)
  assert.equal(isValidEmail(''), false)
})

test('parseCsvRows handles basic and quoted CSV with commas and escaped quotes', () => {
  const csv = 'name,email,company\n"Doe, Jane",jane@example.com,"Acme, Inc."\n"He said ""Hello""",john@test.com,Corp'
  const rows = parseCsvRows(csv)

  assert.equal(rows.length, 3)
  assert.deepEqual(rows[0], ['name', 'email', 'company'])
  assert.deepEqual(rows[1], ['Doe, Jane', 'jane@example.com', 'Acme, Inc.'])
  assert.deepEqual(rows[2], ['He said "Hello"', 'john@test.com', 'Corp'])
})

test('parseCsvLeads parses valid leads, skips empty lines, and tracks invalid emails', () => {
  const rawCsv = `
firstName,lastName,email,company
Alex,Mercer,alex@gateways.global,Gateways Global
Sarah,Miller,sarah.m@gateways.global,Gateways Global

Invalid,User,not-an-email,Acme Corp
No,Email,,Test Co

Marcus,Vance,marcus@hypergrowth.com,"Growth, LLC"
`
  const result = parseCsvLeads(rawCsv)

  assert.deepEqual(result.headers, ['firstName', 'lastName', 'email', 'company'])
  assert.equal(result.leads.length, 3)
  assert.equal(result.invalidCount, 2)

  // Verify first valid lead
  assert.deepEqual(result.leads[0], {
    firstName: 'Alex',
    lastName: 'Mercer',
    email: 'alex@gateways.global',
    company: 'Gateways Global',
  })

  // Verify quoted lead with comma
  assert.deepEqual(result.leads[2], {
    firstName: 'Marcus',
    lastName: 'Vance',
    email: 'marcus@hypergrowth.com',
    company: 'Growth, LLC',
  })
})

test('parseCsvLeads handles fallback to first column if no email header exists', () => {
  const rawCsv = `
recipient,company
dave@acme.org,Acme
bad-email,Bad Corp
`
  const result = parseCsvLeads(rawCsv)
  assert.equal(result.leads.length, 1)
  assert.equal(result.leads[0].recipient, 'dave@acme.org')
  assert.equal(result.invalidCount, 1)
})

test('resolveSpintax resolves simple and nested spintax', () => {
  const simple = '{A|B|C}'
  const simpleResults = new Set<string>()
  for (let i = 0; i < 50; i++) {
    const res = resolveSpintax(simple)
    assert.ok(['A', 'B', 'C'].includes(res))
    simpleResults.add(res)
  }
  // All options should be generated across 50 runs
  assert.ok(simpleResults.size > 1)

  // Nested spintax: {Hi|{Hello|Hey}}
  const nested = '{Hi|{Hello|Hey}}'
  const nestedResults = new Set<string>()
  for (let i = 0; i < 50; i++) {
    const res = resolveSpintax(nested)
    assert.ok(['Hi', 'Hello', 'Hey'].includes(res), `Unexpected output: ${res}`)
    nestedResults.add(res)
  }
  assert.ok(nestedResults.size > 1)
})

test('resolveSpintax preserves variable placeholders without pipes', () => {
  const template = '{Hi|Hello} {{firstName}}, welcome to {company}!'
  for (let i = 0; i < 20; i++) {
    const res = resolveSpintax(template)
    assert.ok(res.startsWith('Hi {{firstName}}') || res.startsWith('Hello {{firstName}}'))
    assert.ok(res.endsWith(', welcome to {company}!'))
  }
})

test('interpolateVariables replaces variables and handles missing keys gracefully', () => {
  const template = 'Hi {{firstName}}, does {{company}} want more revenue? Contact {email} or {{not_found}}.'
  const data = {
    firstName: 'Elena',
    company: 'Vanguard',
    email: 'elena@vanguardtech.co',
  }

  const output = interpolateVariables(template, data)
  assert.equal(output, 'Hi Elena, does Vanguard want more revenue? Contact elena@vanguardtech.co or .')
  // Verify it never produces "undefined"
  assert.ok(!output.includes('undefined'))
})

test('interpolateVariables supports inline fallback syntax and case-insensitive keys', () => {
  const template = 'Hey {{first_name|friend}}, your team at {{Company Name}} is great!'
  const data = {
    'First Name': 'Jordan',
    companyname: 'Stripe',
  }

  const output = interpolateVariables(template, data)
  assert.equal(output, 'Hey Jordan, your team at Stripe is great!')

  const templateWithMissing = 'Hey {{nickname|valued partner}}!'
  const outputFallback = interpolateVariables(templateWithMissing, {})
  assert.equal(outputFallback, 'Hey valued partner!')
})

test('extractVariables extracts all unique variable placeholders', () => {
  const template = 'Hi {{firstName}}, reach us at {{email}} or {company}. PS: {{firstName}}'
  const vars = extractVariables(template)
  assert.deepEqual(vars.sort(), ['company', 'email', 'firstName'].sort())
})
