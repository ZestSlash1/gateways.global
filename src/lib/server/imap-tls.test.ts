import test from 'node:test'
import assert from 'node:assert/strict'
import { scannerTls } from './imap-tls'

test('scanner keeps normal system trust unless a certificate is configured', () => {
  assert.deepEqual(scannerTls({ NODE_ENV: 'test' }), { servername: undefined, tls: { rejectUnauthorized: true } })
})

test('scanner requires a named server and a readable certificate for private trust', () => {
  const env = { NODE_ENV: 'test' as const, BOUNCE_IMAP_CA_FILE: '/test.pem' }
  assert.throws(() => scannerTls(env), /SERVERNAME/)
  const named = { ...env, BOUNCE_IMAP_SERVERNAME: 'mx.example.org' }
  assert.throws(() => scannerTls(named, () => ''), /Invalid IMAP/)
  const ca = '-----BEGIN CERTIFICATE-----'
  assert.deepEqual(scannerTls(named, path => {
    assert.equal(path, '/test.pem')
    return ca
  }), { servername: 'mx.example.org', tls: { ca, rejectUnauthorized: true } })
})
