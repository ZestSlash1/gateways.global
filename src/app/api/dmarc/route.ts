import { NextRequest, NextResponse } from 'next/server'
import { promises as dnsPromises } from 'node:dns'
import { auditDmarcRecord, parseDmarcAggregateXml, type DmarcAggregateReport } from '@/lib/server/dmarc-analyzer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_DOMAINS = ['gateways.global', 'getgatewaysglobal.com', 'getgatewaysglobal.net']

const resolver = new dnsPromises.Resolver({ timeout: 3000, tries: 2 })

async function lookupDmarcTxt(domain: string): Promise<string | null> {
  try {
    const records = await resolver.resolveTxt(`_dmarc.${domain}`)
    const flattened = records.map((chunks) => chunks.join(''))
    const dmarcRecord = flattened.find((t) => /^v=dmarc1/i.test(t.trim()))
    return dmarcRecord || null
  } catch {
    return null
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const domainParam = searchParams.get('domain')?.trim().toLowerCase()

    const targetDomains = domainParam ? [domainParam] : DEFAULT_DOMAINS

    const reports = await Promise.all(
      targetDomains.map(async (domain) => {
        const recordText = await lookupDmarcTxt(domain)
        const audit = auditDmarcRecord(domain, recordText || undefined)

        return {
          domain,
          published: Boolean(recordText),
          rawRecord: recordText,
          compliant: audit.compliant,
          policy: audit.parsed?.policy || null,
          rua: audit.parsed?.rua || [],
          adkim: audit.parsed?.adkim || 'r',
          aspf: audit.parsed?.aspf || 'r',
          pct: audit.parsed?.pct ?? 100,
          warnings: audit.warnings,
          errors: audit.errors,
        }
      })
    )

    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      domains: reports,
    })
  } catch (err) {
    console.error('[dmarc/route] GET error:', err)
    return NextResponse.json(
      { error: 'Failed to inspect DMARC status', message: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || ''
    let xmlContent = ''

    if (contentType.includes('application/json')) {
      const body = await req.json()
      xmlContent = body.xml || body.reportXml || ''
    } else {
      xmlContent = await req.text()
    }

    if (!xmlContent || !xmlContent.includes('<feedback')) {
      return NextResponse.json(
        { error: 'Invalid payload. Expected XML aggregate feedback report containing <feedback> root element.' },
        { status: 400 }
      )
    }

    const report: DmarcAggregateReport = parseDmarcAggregateXml(xmlContent)

    return NextResponse.json({
      status: 'analyzed',
      report,
    })
  } catch (err) {
    console.error('[dmarc/route] POST error:', err)
    return NextResponse.json(
      { error: 'Failed to parse DMARC aggregate report', message: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    )
  }
}
