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

test('resolveSpintax preserves double-brace fallback variables without splitting on pipes', () => {
  const template = '{Hi|Hello} {{firstName|there}}, welcome to {company}!'
  for (let i = 0; i < 20; i++) {
    const res = resolveSpintax(template)
    // The {{firstName|there}} token MUST NOT be split into {firstName} or {there}
    assert.ok(
      res.includes('{{firstName|there}}'),
      `Expected {{firstName|there}} to be preserved, got: ${res}`
    )
    assert.ok(res.startsWith('Hi ') || res.startsWith('Hello '))
    assert.ok(res.endsWith(', welcome to {company}!'))
  }
})

test('interpolateVariables does NOT collide with spintax syntax', () => {
  // If interpolateVariables is passed unspun spintax, it must not treat {Hi|Hello} as a single-brace fallback
  const raw = '{Hi|Hello} {firstName}'
  const output = interpolateVariables(raw, { firstName: 'Alex' })
  assert.equal(output, '{Hi|Hello} Alex')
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
  assert.ok(!output.includes('undefined'))
})

test('interpolateVariables supports double-brace fallback syntax and case-insensitive keys', () => {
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

test('extractVariables extracts variables without false-positive spintax collisions', () => {
  const template = '{Hi|Hello} {{firstName|friend}}, reach us at {{email}} or {company}. {A|B}'
  const vars = extractVariables(template)
  // {Hi|Hello} and {A|B} should NOT be extracted as variable names
  assert.deepEqual(vars.sort(), ['company', 'email', 'firstName'].sort())
})

test('full pipeline: resolveSpintax followed by interpolateVariables works end-to-end', () => {
  const template = '{Hi|Hey} {{firstName|valued customer}}, saw {company} is growing.'
  const spun = resolveSpintax(template)
  assert.ok(spun.includes('{{firstName|valued customer}}'))
  assert.ok(spun.includes('{company}'))

  // Case 1: lead has firstName and company
  const lead1 = { firstName: 'Taylor', company: 'Linear' }
  const out1 = interpolateVariables(spun, lead1)
  assert.ok(out1.startsWith('Hi Taylor') || out1.startsWith('Hey Taylor'))
  assert.ok(out1.endsWith('saw Linear is growing.'))

  // Case 2: lead is missing firstName, should use fallback
  const lead2 = { company: 'Vercel' }
  const out2 = interpolateVariables(spun, lead2)
  assert.ok(out2.startsWith('Hi valued customer') || out2.startsWith('Hey valued customer'))
  assert.ok(out2.endsWith('saw Vercel is growing.'))
})
