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
import { deflateRawSync, gzipSync } from 'node:zlib'
import {
  classifyDmarcHealth,
  extractReportXml,
  summarizeDmarcReports,
  unzipEntries,
  type DmarcDomainSummary,
  type StoredDmarcReport,
} from './dmarc-reports'

const OUR_IP = '2.28.233.244'

const REPORT_XML = `<?xml version="1.0" encoding="UTF-8" ?>
<feedback>
  <report_metadata><org_name>google.com</org_name><email>noreply-dmarc-support@google.com</email>
    <report_id>123456789</report_id><date_range><begin>1759190400</begin><end>1759276799</end></date_range></report_metadata>
  <policy_published><domain>getgatewaysglobal.net</domain><adkim>r</adkim><aspf>r</aspf><p>quarantine</p><pct>100</pct></policy_published>
  <record><row><source_ip>${OUR_IP}</source_ip><count>40</count>
    <policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row>
    <identifiers><header_from>getgatewaysglobal.net</header_from></identifiers>
    <auth_results><dkim><domain>getgatewaysglobal.net</domain><result>pass</result></dkim><spf><domain>getgatewaysglobal.net</domain><result>pass</result></spf></auth_results></record>
</feedback>`

/** A one-file zip; with dataDescriptor the local header carries zero sizes, like Google's. */
function makeZip(name: string, content: Buffer, dataDescriptor = false): Buffer {
  const data = deflateRawSync(content)
  const nameBuf = Buffer.from(name)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(dataDescriptor ? 0x08 : 0, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(dataDescriptor ? 0 : data.length, 18)
  local.writeUInt32LE(dataDescriptor ? 0 : content.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  const descriptor = Buffer.alloc(dataDescriptor ? 16 : 0)
  if (dataDescriptor) {
    descriptor.writeUInt32LE(0x08074b50, 0)
    descriptor.writeUInt32LE(data.length, 8)
    descriptor.writeUInt32LE(content.length, 12)
  }
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(dataDescriptor ? 0x08 : 0, 8)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt32LE(content.length, 24)
  central.writeUInt16LE(nameBuf.length, 28)
  central.writeUInt32LE(0, 42)
  const centralOffset = local.length + nameBuf.length + data.length + descriptor.length
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(central.length + nameBuf.length, 12)
  eocd.writeUInt32LE(centralOffset, 16)
  return Buffer.concat([local, nameBuf, data, descriptor, central, nameBuf, eocd])
}

test('unzipEntries reads deflated entries with and without data descriptors', () => {
  const xml = Buffer.from(REPORT_XML)
  assert.equal(unzipEntries(makeZip('report.xml', xml)).at(0)?.toString(), REPORT_XML)
  assert.equal(unzipEntries(makeZip('report.xml', xml, true)).at(0)?.toString(), REPORT_XML)
  assert.throws(() => unzipEntries(Buffer.from('not a zip at all, just text padding the buffer out')), /not a zip/)
})

test('extractReportXml unpacks Google zips, Yahoo/Microsoft gzips and plain XML', () => {
  const xml = Buffer.from(REPORT_XML)
  const found = extractReportXml([
    { filename: 'google.com!getgatewaysglobal.net!1759190400!1759276799.zip', contentType: 'application/zip', content: makeZip('r.xml', xml, true) },
    { filename: 'report.xml.gz', contentType: 'application/gzip', content: gzipSync(xml) },
    { filename: 'report.xml', contentType: 'text/xml', content: xml },
  ])
  assert.equal(found.length, 3)
  for (const report of found) assert.equal(report, REPORT_XML)
})

test('extractReportXml ignores attachments that are not DMARC reports', () => {
  assert.deepEqual(
    extractReportXml([
      { filename: 'invoice.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1.4') },
      { filename: 'notes.xml', contentType: 'text/xml', content: Buffer.from('<notes/>') },
      { filename: 'broken.zip', contentType: 'application/zip', content: Buffer.from('garbage') },
    ]),
    []
  )
})

test('summarizeDmarcReports splits this server from other sources', () => {
  const rows: StoredDmarcReport[] = [
    {
      org_name: 'google.com',
      end_at: '2026-10-01T00:00:00.000Z',
      records: [
        { sourceIp: OUR_IP, count: 40, disposition: 'none', headerFrom: 'getgatewaysglobal.net', dmarcPass: true },
        { sourceIp: OUR_IP, count: 2, disposition: 'quarantine', headerFrom: 'getgatewaysglobal.net', dmarcPass: false },
        { sourceIp: '203.0.113.9', count: 5, disposition: 'quarantine', headerFrom: 'getgatewaysglobal.net', dmarcPass: false },
      ],
    },
    {
      org_name: 'Yahoo',
      end_at: '2026-10-02T00:00:00.000Z',
      records: [{ sourceIp: '198.51.100.7', count: 9, disposition: 'none', headerFrom: 'getgatewaysglobal.net', dmarcPass: true }],
    },
  ]
  const summary = summarizeDmarcReports(rows, [OUR_IP])
  assert.equal(summary.reports, 2)
  assert.deepEqual(summary.reporters, ['Yahoo', 'google.com'])
  assert.deepEqual(summary.ours, { messages: 42, failed: 2 })
  assert.deepEqual(summary.others, [
    { sourceIp: '198.51.100.7', messages: 9, failed: 0 },
    { sourceIp: '203.0.113.9', messages: 5, failed: 5 },
  ])
  assert.equal(summary.lastReportAt, '2026-10-02T00:00:00.000Z')
})

test('summarizeDmarcReports reports no_data before any report arrives', () => {
  const summary = summarizeDmarcReports([], [OUR_IP])
  assert.equal(summary.health, 'no_data')
  assert.deepEqual(summary.ours, { messages: 0, failed: 0 })
})

function summaryWith(
  ours: { messages: number; failed: number },
  others: Array<{ messages: number; failed: number }> = []
): Omit<DmarcDomainSummary, 'health'> {
  return {
    windowDays: 14,
    reports: 3,
    reporters: ['google.com'],
    ours,
    others: others.map((s, i) => ({ sourceIp: `203.0.113.${i + 1}`, ...s })),
    lastReportAt: '2026-10-01T00:00:00.000Z',
  }
}

test('classifyDmarcHealth: clean mail from this server is healthy, forwarders that pass are ignored', () => {
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 500, failed: 0 })), 'healthy')
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 500, failed: 0 }, [{ messages: 300, failed: 0 }])), 'healthy')
})

test('classifyDmarcHealth: this server failing DMARC needs action by rate or by count', () => {
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 100, failed: 5 })), 'action')
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 5000, failed: 25 })), 'action')
})

test('classifyDmarcHealth: a few own failures, or small samples, are only worth watching', () => {
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 100, failed: 4 })), 'watch')
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 10, failed: 3 })), 'watch')
})

test('classifyDmarcHealth: other servers failing DMARC as this domain are worth watching', () => {
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 500, failed: 0 }, [{ messages: 9, failed: 9 }])), 'healthy')
  assert.equal(classifyDmarcHealth(summaryWith({ messages: 500, failed: 0 }, [{ messages: 6, failed: 6 }, { messages: 4, failed: 4 }])), 'watch')
})
