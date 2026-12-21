import test from 'node:test'
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import * as XLSX from 'xlsx'
import {
  parseAndValidateContacts,
  applyDomainAudit,
  buildCleanedSheetData,
  buildCleanedWorkbook,
  ContactRecord,
} from './csv-importer'

test('local parse still classifies syntax and duplicates without any network call', () => {
  const csv = [
    'email',
    'good@example.com',
    'not-an-email',
    'good@example.com', // duplicate
  ].join('\n')

  const result = parseAndValidateContacts(csv)

  assert.equal(result.total, 3)
  assert.equal(result.valid, 1)
  assert.equal(result.invalidSyntax, 1)
  assert.equal(result.duplicates, 1)
  assert.equal(result.likelyTypoDomain, 0)
  assert.equal(result.noMailServer, 0)
  assert.equal(result.alreadySuppressed, 0)

  const statuses = result.contacts.map((c) => c.status)
  assert.deepEqual(statuses.sort(), ['duplicate', 'invalid-syntax', 'valid'])
})

test('applyDomainAudit checks each distinct domain once, not once per row', async (t) => {
  const csv = [
    'email',
    'a@shared.example',
    'b@shared.example',
    'c@shared.example',
  ].join('\n')
  const result = parseAndValidateContacts(csv)
  assert.equal(result.valid, 3)

  let capturedDomains: string[] = []
  const fetchMock = t.mock.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string)
    capturedDomains = body.domains
    return {
      ok: true,
      json: async () => ({
        results: [{ domain: 'shared.example', mailServerStatus: 'ok', isTypoDomain: false }],
        suppressed: [],
      }),
    } as Response
  })
  mock.method(globalThis, 'fetch', fetchMock)

  const audited = await applyDomainAudit(result)

  assert.equal(fetchMock.mock.callCount(), 1)
  assert.deepEqual(capturedDomains, ['shared.example'])
  assert.equal(audited.valid, 3)
})

test('applyDomainAudit reclassifies a no-mail-server domain', async (t) => {
  const csv = ['email', 'x@dead-domain.test'].join('\n')
  const result = parseAndValidateContacts(csv)

  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [{ domain: 'dead-domain.test', mailServerStatus: 'no-mail-server', isTypoDomain: false }],
      suppressed: [],
    }),
  }) as unknown as Response)

  const audited = await applyDomainAudit(result)
  assert.equal(audited.valid, 0)
  assert.equal(audited.noMailServer, 1)
  assert.equal(audited.contacts[0].status, 'no-mail-server')
})

test('applyDomainAudit reclassifies a typo-domain', async (t) => {
  const csv = ['email', 'x@gmial.com'].join('\n')
  const result = parseAndValidateContacts(csv)

  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [{ domain: 'gmial.com', mailServerStatus: 'ok', isTypoDomain: true, typoOf: 'gmail.com' }],
      suppressed: [],
    }),
  }) as unknown as Response)

  const audited = await applyDomainAudit(result)
  assert.equal(audited.likelyTypoDomain, 1)
  assert.equal(audited.contacts[0].status, 'likely-typo-domain')
  assert.equal(audited.contacts[0].typoOf, 'gmail.com')
})

test('applyDomainAudit: suppression takes precedence over a no-mail-server flag on the same row', async (t) => {
  const csv = ['email', 'x@dead-domain.test'].join('\n')
  const result = parseAndValidateContacts(csv)

  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [{ domain: 'dead-domain.test', mailServerStatus: 'no-mail-server', isTypoDomain: false }],
      suppressed: [{ email: 'x@dead-domain.test', reason: 'hard_bounce' }],
    }),
  }) as unknown as Response)

  const audited = await applyDomainAudit(result)
  assert.equal(audited.alreadySuppressed, 1)
  assert.equal(audited.noMailServer, 0)
})

test('applyDomainAudit is a no-op when there are zero valid rows (no network call)', async (t) => {
  const csv = ['email', 'not-an-email'].join('\n')
  const result = parseAndValidateContacts(csv)

  const fetchMock = t.mock.fn()
  mock.method(globalThis, 'fetch', fetchMock)

  const audited = await applyDomainAudit(result)
  assert.equal(fetchMock.mock.callCount(), 0)
  assert.equal(audited, result)
})

test('buildCleanedSheetData formats contacts with verification status and safe-to-send tags', () => {
  const contacts: ContactRecord[] = [
    {
      id: 'c-1',
      email: 'safe@example.com',
      firstName: 'Alice',
      company: 'Acme',
      status: 'deliverable',
      bounceReason: 'Mailbox confirmed',
      engagementTier: 'High',
    },
    {
      id: 'c-2',
      email: 'catchall@example.com',
      status: 'risky',
      bounceReason: 'Catch-all domain',
      isCatchAll: true,
      engagementTier: 'Medium',
    },
    {
      id: 'c-3',
      email: 'dead@example.com',
      status: 'undeliverable',
      bounceReason: 'Mailbox does not exist (550)',
      engagementTier: 'Inactive',
    },
  ]

  const rows = buildCleanedSheetData(contacts)
  assert.equal(rows.length, 3)

  assert.equal(rows[0]['Email'], 'safe@example.com')
  assert.equal(rows[0]['First Name'], 'Alice')
  assert.equal(rows[0]['Verification Status'], 'Deliverable')
  assert.equal(rows[0]['Bounce Risk Reason'], 'Mailbox confirmed')
  assert.equal(rows[0]['Safe to Send'], 'YES')

  assert.equal(rows[1]['Verification Status'], 'Risky')
  assert.equal(rows[1]['Safe to Send'], 'RISKY')

  assert.equal(rows[2]['Verification Status'], 'Undeliverable')
  assert.equal(rows[2]['Safe to Send'], 'NO')
})

test('buildCleanedWorkbook produces a valid XLSX workbook with Cleaned Contacts sheet', () => {
  const contacts: ContactRecord[] = [
    {
      id: 'c-1',
      email: 'test@example.com',
      status: 'deliverable',
      bounceReason: 'Mailbox confirmed',
      engagementTier: 'High',
    },
  ]

  const wb = buildCleanedWorkbook(contacts)
  assert.ok(wb.SheetNames.includes('Cleaned Contacts'))

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
  const readBack = XLSX.read(buf, { type: 'buffer' })
  assert.ok(readBack.SheetNames.includes('Cleaned Contacts'))
})

test('applyDomainAudit classifies safe mailbox as deliverable and invalid as undeliverable', async () => {
  const csv = ['email', 'safe@test.com', 'bad@test.com'].join('\n')
  const result = parseAndValidateContacts(csv)

  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      results: [{ domain: 'test.com', mailServerStatus: 'ok', isTypoDomain: false }],
      suppressed: [],
      mailboxVerifications: [
        {
          email: 'safe@test.com',
          reachability: 'safe',
          isDeliverable: true,
          isCatchAll: false,
          isDisposable: false,
          isRoleAccount: false,
          bounceReason: 'Mailbox confirmed',
        },
        {
          email: 'bad@test.com',
          reachability: 'invalid',
          isDeliverable: false,
          isCatchAll: false,
          isDisposable: false,
          isRoleAccount: false,
          bounceReason: 'Mailbox does not exist (550)',
        },
      ],
      reacherActive: true,
    }),
  }) as unknown as Response)

  const audited = await applyDomainAudit(result)
  assert.equal(audited.deliverable, 1)
  assert.equal(audited.undeliverable, 1)
  assert.equal(audited.contacts[0].status, 'deliverable')
  assert.equal(audited.contacts[1].status, 'undeliverable')
  assert.equal(audited.reacherActive, true)
})

test('applyDomainAudit emits progress updates and remaining time with batching', async () => {
  const emails = ['e1@test.com', 'e2@test.com', 'e3@test.com', 'e4@test.com', 'e5@test.com']
  const csv = ['email', ...emails].join('\n')
  const result = parseAndValidateContacts(csv)

  mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse((init?.body as string) || '{}')
    const requestedEmails: string[] = body.emails || []
    return {
      ok: true,
      json: async () => ({
        results: [{ domain: 'test.com', mailServerStatus: 'ok', isTypoDomain: false }],
        suppressed: [],
        mailboxVerifications: requestedEmails.map((email) => ({
          email,
          reachability: 'safe',
          isDeliverable: true,
          isCatchAll: false,
          isDisposable: false,
          isRoleAccount: false,
          bounceReason: 'Mailbox confirmed',
        })),
        reacherActive: true,
      }),
    }
  })

  const progressUpdates: any[] = []
  const audited = await applyDomainAudit(
    result,
    'gateways.global',
    (p) => {
      progressUpdates.push({ ...p })
    },
    2 // batchSize of 2 so 5 items result in 3 batches
  )

  assert.ok(progressUpdates.length >= 3, `Expected at least 3 progress updates, got ${progressUpdates.length}`)
  const lastProgress = progressUpdates[progressUpdates.length - 1]
  assert.equal(lastProgress.completed, 5)
  assert.equal(lastProgress.total, 5)
  assert.equal(lastProgress.percent, 100)
  assert.equal(lastProgress.estimatedSecondsRemaining, 0)
  assert.equal(audited.deliverable, 5)
})



test('applyDomainAudit can skip the per-address mailbox check (verified at send time instead)', async (t) => {
  const result = parseAndValidateContacts(['email', 'a@test.com', 'b@test.com'].join('\n'))
  const bodies: any[] = []
  mock.method(globalThis, 'fetch', async (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(init?.body as string))
    return {
      ok: true,
      json: async () => ({
        results: [{ domain: 'test.com', mailServerStatus: 'ok', isTypoDomain: false }],
        suppressed: [],
        mailboxVerifications: [],
        reacherActive: false,
      }),
    } as unknown as Response
  })
  t.after(() => mock.restoreAll())

  const audited = await applyDomainAudit(result, 'gateways.global', undefined, 1000, { verifyMailboxes: false })

  assert.equal(bodies.length, 1)
  assert.equal(bodies[0].verifyMailboxes, false)
  // Not mailbox-checked, still sendable: the send-time check decides.
  assert.deepEqual(audited.contacts.map((c) => c.status), ['valid', 'valid'])
  assert.equal(audited.valid, 2)
})

test('applyDomainAudit retries a failed batch once before giving up', async (t) => {
  const result = parseAndValidateContacts(['email', 'a@test.com'].join('\n'))
  let calls = 0
  mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls === 1) return { ok: false, status: 502 } as Response
    return {
      ok: true,
      json: async () => ({ results: [{ domain: 'test.com', mailServerStatus: 'ok', isTypoDomain: false }], suppressed: [] }),
    } as unknown as Response
  })
  t.after(() => mock.restoreAll())

  const audited = await applyDomainAudit(result)
  assert.equal(calls, 2)
  assert.equal(audited.valid, 1)

  calls = 0
  mock.method(globalThis, 'fetch', async () => {
    calls++
    return { ok: false, status: 503 } as Response
  })
  await assert.rejects(applyDomainAudit(result), /Domain audit request failed: 503/)
  assert.equal(calls, 2)
})

test('first Gmail row is data and CSV quotes preserve column positions', () => {
  assert.equal(parseAndValidateContacts('first@gmail.com\nsecond@yahoo.com').valid, 2)
  const row = parseAndValidateContacts('company,email\n"Name, Inc.",user@outlook.com').contacts[0]
  assert.equal(row.company, 'Name, Inc.')
  assert.equal(row.email, 'user@outlook.com')
})

test('tab separated lists support work email and preserve first row without a header', () => {
  for (const header of ['', 'Company\tWork Email\n']) {
    const list = parseAndValidateContacts(header + 'Vendor\t<one@icloud.com>\nSecond\ttwo@outlook.com')
    assert.deepEqual(list.contacts.map(c => c.email), ['one@icloud.com', 'two@outlook.com'])
  }
})
