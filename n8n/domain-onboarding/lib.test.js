const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  ONBOARDING_STEPS, findNewDomains, pickNextStep, stepRecord, planDns, planForwards, planMailboxes, normalizeContent,
} = require('./lib')

test('findNewDomains: only active domains registered since the cutoff that are not known yet', () => {
  const pb = [
    { domain: 'Old.com', status: 'ACTIVE', createDate: '2025-01-01 10:00:00', apiAccess: 1 },
    { domain: 'new-one.com', status: 'ACTIVE', createDate: '2026-10-03 09:00:00', apiAccess: 1 },
    { domain: 'known.com', status: 'ACTIVE', createDate: '2026-10-04 09:00:00', apiAccess: 1 },
    { domain: 'pending.com', status: 'PENDING', createDate: '2026-10-05 09:00:00', apiAccess: 0 },
  ]
  assert.deepEqual(findNewDomains(pb, ['KNOWN.com'], '2026-10-03'), [
    { domain: 'new-one.com', createDate: '2026-10-03 09:00:00', apiAccess: true },
  ])
})

const now = Date.parse('2026-10-03T12:00:00Z')
const steps = (doneUpTo, extra = []) => [
  ...ONBOARDING_STEPS.slice(0, doneUpTo).map((step) => ({ step, status: 'done', attempts: 1, updated_at: '2026-10-03T10:00:00Z' })),
  ...extra,
]

test('pickNextStep: walks the checklist in order and treats a missing row as pending', () => {
  const pick = pickNextStep([{ domain: 'a.com', created_at: '2026-10-03T09:00:00Z', domain_onboarding_steps: steps(2) }], 48, now)
  assert.deepEqual({ domain: pick.domain, step: pick.step, attempts: pick.attempts }, { domain: 'a.com', step: ONBOARDING_STEPS[2], attempts: 0 })
})

test('pickNextStep: skipped steps count as finished; all finished -> nothing', () => {
  const all = ONBOARDING_STEPS.map((step) => ({ step, status: step === 'auto_renew' ? 'skipped' : 'done', attempts: 1 }))
  assert.equal(pickNextStep([{ domain: 'a.com', domain_onboarding_steps: all }], 48, now), null)
})

test('pickNextStep: a failed step waits out its backoff, a stuck one is left for a person', () => {
  const failedJustNow = { step: 'mailcow_domain', status: 'failed', attempts: 3, updated_at: '2026-10-03T11:55:00Z' }
  assert.equal(pickNextStep([{ domain: 'a.com', domain_onboarding_steps: [failedJustNow] }], 48, now), null)
  const failedLongAgo = { ...failedJustNow, updated_at: '2026-10-03T11:00:00Z' }
  assert.equal(pickNextStep([{ domain: 'a.com', domain_onboarding_steps: [failedLongAgo] }], 48, now).step, 'mailcow_domain')
  const stuck = { ...failedLongAgo, attempts: 48 }
  assert.equal(pickNextStep([{ domain: 'a.com', domain_onboarding_steps: [stuck] }], 48, now), null)
})

test('pickNextStep: the domain that waited longest goes first', () => {
  const pick = pickNextStep([
    { domain: 'recent.com', domain_onboarding_steps: [{ step: 'mailcow_domain', status: 'pending', attempts: 0, updated_at: '2026-10-03T11:00:00Z' }] },
    { domain: 'older.com', domain_onboarding_steps: [{ step: 'mailcow_domain', status: 'pending', attempts: 0, updated_at: '2026-10-03T08:00:00Z' }] },
  ], 48, now)
  assert.equal(pick.domain, 'older.com')
})

test('stepRecord: done / failed / soft-skipped / final', () => {
  const pick = { domain: 'a.com', step: 'dns_verify', attempts: 2 }
  assert.equal(stepRecord(pick, { ok: true }, 48, 't').status, 'done')
  const failed = stepRecord(pick, { ok: false, error: 'nope' }, 48, 't')
  assert.deepEqual([failed.status, failed.attempts, failed.last_error], ['failed', 3, 'nope'])
  assert.equal(stepRecord(pick, { ok: false, soft: true, error: 'x' }, 48, 't').status, 'skipped')
  assert.equal(stepRecord(pick, { ok: false, final: true, error: 'listed' }, 48, 't').attempts, 48)
})

const checks = [
  { type: 'MX', host: '@', recordType: 'MX', expected: '10 mx.gateways.global' },
  { type: 'SPF', host: '@', recordType: 'TXT', expected: 'v=spf1 ip4:2.28.233.244 mx ~all' },
  { type: 'DKIM', host: 'dkim._domainkey', recordType: 'TXT', expected: 'v=DKIM1;k=rsa;t=s;s=email;p=MIIBIjAN' },
  { type: 'DMARC', host: '_dmarc', recordType: 'TXT', expected: 'v=DMARC1; p=quarantine; rua=mailto:postmaster@new.com; adkim=r; aspf=r' },
  { type: 'LINKS', host: 'links', recordType: 'A', expected: '2.28.233.244' },
]

test('planDns: a fresh Porkbun zone loses its parking + forwarding MX and gains the five records', () => {
  const records = [
    { id: '1', name: 'new.com', type: 'ALIAS', content: 'pixie.porkbun.com', prio: null },
    { id: '2', name: '*.new.com', type: 'CNAME', content: 'pixie.porkbun.com', prio: null },
    { id: '3', name: 'new.com', type: 'MX', content: 'fwd1.porkbun.com', prio: '10' },
    { id: '4', name: 'new.com', type: 'TXT', content: 'v=spf1 include:_spf.porkbun.com ~all', prio: null },
    { id: '5', name: 'new.com', type: 'TXT', content: 'google-site-verification=abc', prio: null },
    { id: '6', name: 'new.com', type: 'ALIAS', content: 'uixie.porkbun.com', prio: null },
  ]
  const { ops, error } = planDns('new.com', checks, records)
  assert.equal(error, undefined)
  assert.deepEqual(ops.filter((o) => o.op === 'delete').map((o) => o.id).sort(), ['1', '2', '3', '4'])
  const creates = ops.filter((o) => o.op === 'create')
  assert.deepEqual(creates.map((o) => `${o.type} ${o.name}`), ['MX ', 'TXT ', 'TXT dkim._domainkey', 'TXT _dmarc', 'A links'])
  assert.equal(creates[0].prio, 10)
  assert.equal(creates[0].content, 'mx.gateways.global')
  assert.ok(ops.findIndex((o) => o.op === 'create') > ops.findIndex((o) => o.op === 'delete'), 'deletes first')
})

test('planDns: a zone that already matches needs no changes (safe to re-run)', () => {
  const records = [
    { id: '1', name: 'new.com', type: 'MX', content: 'mx.gateways.global', prio: '10' },
    { id: '2', name: 'new.com', type: 'TXT', content: '"v=spf1 ip4:2.28.233.244 mx ~all"', prio: null },
    { id: '3', name: 'dkim._domainkey.new.com', type: 'TXT', content: 'v=DKIM1;k=rsa;t=s;s=email;p=MIIBIjAN', prio: null },
    { id: '4', name: '_dmarc.new.com', type: 'TXT', content: 'v=DMARC1; p=quarantine; rua=mailto:postmaster@new.com; adkim=r; aspf=r', prio: null },
    { id: '5', name: 'links.new.com', type: 'A', content: '2.28.233.244', prio: null },
  ]
  assert.deepEqual(planDns('new.com', checks, records).ops, [])
})

test('planDns: a stale DKIM key is replaced, not duplicated', () => {
  const records = [{ id: '9', name: 'dkim._domainkey.new.com', type: 'TXT', content: 'v=DKIM1;k=rsa;p=OLDKEY', prio: null }]
  const ops = planDns('new.com', checks, records).ops
  assert.ok(ops.some((o) => o.op === 'delete' && o.id === '9'))
  assert.equal(ops.filter((o) => o.op === 'create' && o.name === 'dkim._domainkey').length, 1)
})

test('planDns: refuses to publish when the DKIM key is not known yet', () => {
  const bad = checks.map((c) => (c.type === 'DKIM' ? { ...c, expected: '(mail server unreachable -- expected key unknown)' } : c))
  assert.match(planDns('new.com', bad, []).error, /DKIM/)
})

test('normalizeContent: joins split TXT strings', () => {
  assert.equal(normalizeContent('TXT', '"v=DKIM1; p=AAA" "BBB"'), 'v=DKIM1; p=AAABBB')
})

test('planForwards: adds apex + www once, replaces a wrong one, leaves a right one', () => {
  assert.deepEqual(planForwards('new.com', [], 'https://gateways.global').map((o) => `${o.op}:${o.subdomain}`), ['create:', 'create:www'])
  const ops = planForwards('new.com', [
    { id: '1', subdomain: '', location: 'https://gateways.global', type: 'permanent' },
    { id: '2', subdomain: 'www', location: 'https://elsewhere.com', type: 'temporary' },
  ], 'https://gateways.global')
  assert.deepEqual(ops.map((o) => `${o.op}:${o.subdomain}:${o.id || ''}`), ['delete:www:2', 'create:www:'])
})

test('planMailboxes: five different people, ascii first names, first.last on a clash', () => {
  const names = ['Sarah Khan', 'Omar Siddiqui', 'José Ortiz', 'Sarah Malik', 'Lena Fischer', 'Ravi Patel']
  const { mailboxes } = planMailboxes('new.com', names, 5)
  assert.equal(mailboxes.length, 5)
  assert.equal(new Set(mailboxes.map((m) => m.prefix)).size, 5)
  for (const m of mailboxes) assert.match(m.prefix, /^[a-z]+(\.[a-z]+)?$/)
  if (mailboxes.some((m) => m.displayName === 'José Ortiz')) assert.ok(mailboxes.some((m) => m.prefix === 'jose'))
  const both = planMailboxes('x.com', ['Sarah Khan', 'Sarah Malik'], 2).mailboxes.map((m) => m.prefix).sort()
  assert.deepEqual(both, ['sarah.khan', 'sarah.malik'])
})

test('planMailboxes: too few names is a clear error, not a partial run', () => {
  assert.match(planMailboxes('new.com', ['Only One'], 5).error, /at least 5 sender names/)
})
