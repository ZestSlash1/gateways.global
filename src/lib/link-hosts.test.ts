import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandDomain, linkHostBaseDomain } from './link-hosts'

test('linkHostBaseDomain: only links.<registrable domain> names', () => {
  assert.equal(linkHostBaseDomain('links.getgatewaysglobal.net'), 'getgatewaysglobal.net')
  assert.equal(linkHostBaseDomain('LINKS.Example.co.uk.'), 'example.co.uk')
  for (const bad of ['mail.gateways.global', 'links.', 'links', 'xlinks.example.com', 'links.example', 'links.ex ample.com', 'links.-bad.com', '']) {
    assert.equal(linkHostBaseDomain(bad), null, bad)
  }
})

test('brandDomain: the dashboard host minus its first label', () => {
  assert.equal(brandDomain('https://mail.gateways.global'), 'gateways.global')
  assert.equal(brandDomain('https://example.com/'), 'example.com')
  assert.equal(brandDomain('not a url'), null)
})
