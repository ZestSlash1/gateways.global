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
import {
  getOrganizationalDomain,
  verifyDmarcAlignment,
  parseDmarcAggregateXml,
  auditDmarcRecord,
} from './dmarc-analyzer'

test('getOrganizationalDomain resolves standard and multi-part TLD domains', () => {
  assert.equal(getOrganizationalDomain('getgatewaysglobal.com'), 'getgatewaysglobal.com')
  assert.equal(getOrganizationalDomain('mail.getgatewaysglobal.com'), 'getgatewaysglobal.com')
  assert.equal(getOrganizationalDomain('sub.mail.getgatewaysglobal.com'), 'getgatewaysglobal.com')
  assert.equal(getOrganizationalDomain('gateways.co.uk'), 'gateways.co.uk')
  assert.equal(getOrganizationalDomain('mailer.gateways.co.uk'), 'gateways.co.uk')
})

test('verifyDmarcAlignment: relaxed mode allows organizational domain matches', () => {
  const result = verifyDmarcAlignment({
    fromAddress: 'dispatch@mail.getgatewaysglobal.com',
    dkimDomain: 'getgatewaysglobal.com',
    dkimPass: true,
    spfDomain: 'bounce.getgatewaysglobal.com',
    spfPass: true,
    adkim: 'r',
    aspf: 'r',
  })

  assert.equal(result.dmarcPass, true)
  assert.equal(result.dkimAligned, true)
  assert.equal(result.spfAligned, true)
  assert.equal(result.disposition, 'none')
})

test('verifyDmarcAlignment: strict mode requires exact FQDN match', () => {
  const result = verifyDmarcAlignment({
    fromAddress: 'dispatch@mail.getgatewaysglobal.com',
    dkimDomain: 'getgatewaysglobal.com',
    dkimPass: true,
    spfDomain: 'mail.getgatewaysglobal.com',
    spfPass: true,
    adkim: 's',
    aspf: 's',
  })

  // DKIM fails strict alignment because mail.getgatewaysglobal.com != getgatewaysglobal.com
  assert.equal(result.dkimAligned, false)
  // SPF passes strict alignment because mail.getgatewaysglobal.com === mail.getgatewaysglobal.com
  assert.equal(result.spfAligned, true)
  // Overall DMARC still passes because SPF is aligned & pass
  assert.equal(result.dmarcPass, true)
})

test('verifyDmarcAlignment: fails when neither DKIM nor SPF align', () => {
  const result = verifyDmarcAlignment({
    fromAddress: 'dispatch@getgatewaysglobal.com',
    dkimDomain: 'unrelateddomain.com',
    dkimPass: true,
    spfDomain: 'sendgrid.net',
    spfPass: true,
    adkim: 'r',
    aspf: 'r',
    policy: 'quarantine',
  })

  assert.equal(result.dmarcPass, false)
  assert.equal(result.disposition, 'quarantine')
  assert.match(result.summary, /DMARC FAIL/)
})

test('parseDmarcAggregateXml extracts records, telemetry, and identifies failing IPs', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8" ?>
<feedback>
  <report_metadata>
    <org_name>google.com</org_name>
    <email>noreply-dmarc-support@google.com</email>
    <report_id>1234567890123456789</report_id>
    <date_range>
      <begin>1727000000</begin>
      <end>1727086400</end>
    </date_range>
  </report_metadata>
  <policy_published>
    <domain>getgatewaysglobal.com</domain>
    <adkim>r</adkim>
    <aspf>r</aspf>
    <p>quarantine</p>
    <sp>quarantine</sp>
    <pct>100</pct>
  </policy_published>
  <record>
    <row>
      <source_ip>2.28.233.244</source_ip>
      <count>150</count>
      <policy_evaluated>
        <disposition>none</disposition>
        <dkim>pass</dkim>
        <spf>pass</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>getgatewaysglobal.com</header_from>
    </identifiers>
    <auth_results>
      <dkim>
        <domain>getgatewaysglobal.com</domain>
        <result>pass</result>
        <selector>dkim</selector>
      </dkim>
      <spf>
        <domain>getgatewaysglobal.com</domain>
        <result>pass</result>
      </spf>
    </auth_results>
  </record>
  <record>
    <row>
      <source_ip>198.51.100.42</source_ip>
      <count>5</count>
      <policy_evaluated>
        <disposition>quarantine</disposition>
        <dkim>fail</dkim>
        <spf>fail</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>getgatewaysglobal.com</header_from>
    </identifiers>
    <auth_results>
      <spf>
        <domain>badspoofer.net</domain>
        <result>fail</result>
      </spf>
    </auth_results>
  </record>
</feedback>`

  const report = parseDmarcAggregateXml(sampleXml)

  assert.equal(report.orgName, 'google.com')
  assert.equal(report.policyPublished.domain, 'getgatewaysglobal.com')
  assert.equal(report.policyPublished.policy, 'quarantine')
  assert.equal(report.totalMessages, 155)
  assert.equal(report.passCount, 150)
  assert.equal(report.failCount, 5)
  assert.equal(report.passRatePercent, 96.77)
  assert.deepEqual(report.failingIps, ['198.51.100.42'])
  assert.equal(report.records.length, 2)
  assert.equal(report.records[0].dmarcPass, true)
  assert.equal(report.records[1].dmarcPass, false)
})

test('auditDmarcRecord flags missing rua, placeholders, and pct < 100', () => {
  const noRua = auditDmarcRecord('test.com', 'v=DMARC1; p=quarantine; adkim=r; aspf=r')
  assert.equal(noRua.compliant, true)
  assert.equal(noRua.warnings.some((w) => w.includes('Missing rua=')), true)

  const placeholder = auditDmarcRecord('test.com', 'v=DMARC1; p=quarantine; rua=mailto:postmaster@<domain>')
  assert.equal(placeholder.compliant, false)
  assert.equal(placeholder.errors.some((e) => e.includes('placeholder')), true)

  const partialPct = auditDmarcRecord('test.com', 'v=DMARC1; p=quarantine; pct=50; rua=mailto:postmaster@test.com')
  assert.equal(partialPct.compliant, true)
  assert.equal(partialPct.warnings.some((w) => w.includes('pct=50%')), true)

  const good = auditDmarcRecord('test.com', 'v=DMARC1; p=quarantine; rua=mailto:postmaster@test.com; adkim=r; aspf=r')
  assert.equal(good.compliant, true)
  assert.equal(good.errors.length, 0)
  assert.equal(good.warnings.length, 0)
})
