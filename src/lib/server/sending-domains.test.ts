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
  // Ignore in environments where 'module' is unavailable
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { ipv4InCidr, extractDkimPublicKey, parseDmarc, spfAuthorizes, checkDkim } from './sending-domains'

const IP = '2.28.233.244'

function fakeDns(zone: {
  txt?: Record<string, string[]>
  a?: Record<string, string[]>
  mx?: Record<string, Array<{ priority: number; exchange: string }>>
}) {
  return {
    txt: async (h: string) => zone.txt?.[h] ?? [],
    a: async (h: string) => zone.a?.[h] ?? [],
    mx: async (h: string) => zone.mx?.[h] ?? [],
  }
}

test('ipv4InCidr matches single hosts and ranges', () => {
  assert.equal(ipv4InCidr(IP, IP), true)
  assert.equal(ipv4InCidr(IP, '2.28.233.0/24'), true)
  assert.equal(ipv4InCidr(IP, '2.28.232.0/24'), false)
  assert.equal(ipv4InCidr(IP, '0.0.0.0/0'), true)
  assert.equal(ipv4InCidr(IP, 'not-an-ip'), false)
})

test('spfAuthorizes: "mx" authorizes the IP the MX host resolves to', async () => {
  const dns = fakeDns({
    txt: { 'gateways.global': ['v=spf1 mx ~all'] },
    mx: { 'gateways.global': [{ priority: 10, exchange: 'mx.gateways.global' }] },
    a: { 'mx.gateways.global': [IP] },
  })
  const result = await spfAuthorizes('gateways.global', IP, dns)
  assert.equal(result.authorized, true)
  assert.match(result.via || '', /mx/)
})

test('spfAuthorizes: ip4 mechanism, and a record that only exists but does not cover the IP', async () => {
  const ok = fakeDns({ txt: { 'a.com': ['v=spf1 ip4:2.28.233.244 mx ~all'] } })
  assert.equal((await spfAuthorizes('a.com', IP, ok)).authorized, true)

  const wrong = fakeDns({ txt: { 'b.com': ['v=spf1 include:_spf.google.com ~all'] }, a: {} })
  assert.equal((await spfAuthorizes('b.com', IP, wrong)).authorized, false)
})

test('spfAuthorizes: follows include and redirect, ignores non-pass qualifiers', async () => {
  const dns = fakeDns({
    txt: {
      'c.com': ['v=spf1 include:relay.c.com -all'],
      'relay.c.com': ['v=spf1 ip4:2.28.233.0/24 ~all'],
      'd.com': ['v=spf1 redirect=c.com'],
      'e.com': ['v=spf1 -ip4:2.28.233.244 ~all'],
    },
  })
  assert.equal((await spfAuthorizes('c.com', IP, dns)).authorized, true)
  assert.equal((await spfAuthorizes('d.com', IP, dns)).authorized, true)
  assert.equal((await spfAuthorizes('e.com', IP, dns)).authorized, false)
})

test('spfAuthorizes: two SPF records is a permerror, not a pass', async () => {
  const dns = fakeDns({ txt: { 'f.com': ['v=spf1 ip4:2.28.233.244 ~all', 'v=spf1 mx ~all'] } })
  assert.equal((await spfAuthorizes('f.com', IP, dns)).authorized, false)
})

test('extractDkimPublicKey pulls p= across mailcow formatting', () => {
  assert.equal(extractDkimPublicKey('v=DKIM1;k=rsa;t=s;s=email;p=MIIBIjAN BgkqhkiG'), 'MIIBIjANBgkqhkiG')
  assert.equal(extractDkimPublicKey('v=DKIM1; k=rsa; p='), null)
  assert.equal(extractDkimPublicKey('v=spf1 mx ~all'), null)
})

test('parseDmarc flags an un-substituted <domain> report address', () => {
  const parsed = parseDmarc('v=DMARC1; p=quarantine; rua=mailto:postmaster@<domain>; adkim=r; aspf=r')
  assert.equal(parsed.policy, 'quarantine')
  assert.deepEqual(parsed.invalidRua, ['mailto:postmaster@<domain>'])

  const good = parseDmarc('v=DMARC1; p=quarantine; rua=mailto:postmaster@gateways.global; adkim=r; aspf=r')
  assert.deepEqual(good.invalidRua, [])
  assert.deepEqual(good.rua, ['mailto:postmaster@gateways.global'])
})


test('checkDkim enforces 2048-bit RSA minimum for bulk sender compliance', async () => {
  const txtRecord = 'v=DKIM1;k=rsa;t=s;s=email;p=MIIBIjANBgkqhkiG'
  const lookup = async () => [txtRecord]

  const valid2048 = await checkDkim(
    'gateways.global',
    { selector: 'dkim', bits: 2048, txt: txtRecord },
    true,
    lookup
  )
  assert.equal(valid2048.status, 'valid')

  const warn1024 = await checkDkim(
    'gateways.global',
    { selector: 'dkim', bits: 1024, txt: txtRecord },
    true,
    lookup
  )
  assert.equal(warn1024.status, 'warning')
  assert.match(warn1024.detail, /2048/)

  const invalid512 = await checkDkim(
    'gateways.global',
    { selector: 'dkim', bits: 512, txt: txtRecord },
    true,
    lookup
  )
  assert.equal(invalid512.status, 'invalid')
  assert.match(invalid512.detail, /2048/)
})
