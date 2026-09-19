import test from 'node:test'
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { parseAndValidateContacts, applyDomainAudit } from './csv-importer'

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
  assert.equal(audited.contacts[0].status, 'already-suppressed')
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
