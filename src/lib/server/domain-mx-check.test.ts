import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { checkDomainMailAcceptance, clearDomainMxCache } from './domain-mx-check'

function enotfound(): NodeJS.ErrnoException {
  const err = new Error('queryMx ENOTFOUND example.test') as NodeJS.ErrnoException
  err.code = 'ENOTFOUND'
  return err
}

function transientError(): NodeJS.ErrnoException {
  const err = new Error('queryMx ETIMEOUT example.test') as NodeJS.ErrnoException
  err.code = 'ETIMEOUT'
  return err
}

beforeEach(() => {
  clearDomainMxCache()
  mock.restoreAll()
})

test('domain with MX records is ok', async () => {
  mock.method(dns.promises, 'resolveMx', async () => [{ exchange: 'mx.example.test', priority: 10 }])
  const status = await checkDomainMailAcceptance('example.test')
  assert.equal(status, 'ok')
})

test('domain with empty MX but a fallback A record is ok', async () => {
  mock.method(dns.promises, 'resolveMx', async () => [])
  mock.method(dns.promises, 'resolve4', async () => ['203.0.113.5'])
  mock.method(dns.promises, 'resolve6', async () => {
    throw enotfound()
  })
  const status = await checkDomainMailAcceptance('example.test')
  assert.equal(status, 'ok')
})

test('NXDOMAIN on both MX and fallback records is no-mail-server', async () => {
  mock.method(dns.promises, 'resolveMx', async () => {
    throw enotfound()
  })
  mock.method(dns.promises, 'resolve4', async () => {
    throw enotfound()
  })
  mock.method(dns.promises, 'resolve6', async () => {
    throw enotfound()
  })
  const status = await checkDomainMailAcceptance('dead-domain.test')
  assert.equal(status, 'no-mail-server')
})

test('a transient resolver error fails open to ok, not no-mail-server', async () => {
  mock.method(dns.promises, 'resolveMx', async () => {
    throw transientError()
  })
  const status = await checkDomainMailAcceptance('flaky-dns.test')
  assert.equal(status, 'ok')
})

test('a second lookup within the TTL is served from cache, not a new DNS call', async () => {
  const resolveMx = mock.method(dns.promises, 'resolveMx', async () => [
    { exchange: 'mx.example.test', priority: 10 },
  ])

  await checkDomainMailAcceptance('cached.test')
  await checkDomainMailAcceptance('cached.test')

  assert.equal(resolveMx.mock.callCount(), 1)
})

test('cache is keyed per domain - a different domain still triggers its own lookup', async () => {
  const resolveMx = mock.method(dns.promises, 'resolveMx', async () => [
    { exchange: 'mx.example.test', priority: 10 },
  ])

  await checkDomainMailAcceptance('one.test')
  await checkDomainMailAcceptance('two.test')

  assert.equal(resolveMx.mock.callCount(), 2)
})

test('provider uses MX host boundaries and DNS timeouts remain inconclusive', async () => {
  const { inspectDomain } = await import('./domain-mx-check')
  const hosts = ['aspmx.l.google.com', 'mx.mail.protection.outlook.com', 'mx01.mail.icloud.com', 'mta.am0.yahoodns.net', 'notgoogle.com']
  mock.method(dns.promises, 'resolveMx', async () => {
    const exchange = hosts.shift()
    if (!exchange) throw transientError()
    return [{ exchange, priority: 10 }]
  })
  for (const [i, label] of ['Google', 'Microsoft', 'Apple iCloud', 'Yahoo', 'Other MX'].entries()) {
    assert.equal((await inspectDomain('org' + i + '.test')).mailHost, label)
  }
  assert.equal((await inspectDomain('timeout.test')).route, 'unknown')
  assert.equal((await inspectDomain('timeout.test')).route, 'unknown')
})
