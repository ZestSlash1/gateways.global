import { NextRequest, NextResponse } from 'next/server'
import { stripMockOptions } from '@/lib/mock-guard'
import { promises as dnsPromises } from 'node:dns'
import crypto from 'node:crypto'
import { requireRole } from '@/lib/server/auth'
import type {
  PreflightResult,
  PreflightCheckDetails,
  DkimCheckResult,
  DmarcCheckResult,
  PtrCheckResult,
  TemplateComplianceResult,
} from '@/lib/contracts'
import { getCampaign, listmonkRequest } from '@/lib/listmonk'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Extended checks structure satisfying both PreflightCheckDetails and prompt specification:
 * - PreflightCheckDetails (dkim, dmarc, ptr, templateFooter)
 * - Prompt checks (dkim2048, dmarcPolicy, ptrForwardConfirms, templateComplianceFooter)
 */
export interface ExtendedPreflightChecks extends PreflightCheckDetails {
  dkim2048: { pass: boolean; details: string }
  dmarcPolicy: { pass: boolean; details: string }
  ptrForwardConfirms: { pass: boolean; details: string }
  templateComplianceFooter: { pass: boolean; details: string }
}

export interface ExtendedPreflightResult extends PreflightResult {
  pass: boolean
  checks: ExtendedPreflightChecks
}

export interface PreflightRequestBody {
  domain?: string
  selector?: string
  ip?: string
  templateId?: number | string
  templateBody?: string
  body?: string
  html?: string
  content?: string
  campaignId?: number | string
  mock?: boolean | 'pass' | 'fail'
  mockDkimPass?: boolean
  mockDkimBitLength?: number
  mockDmarcPolicy?: 'reject' | 'quarantine' | 'none' | 'missing'
  mockPtrPass?: boolean
  mockTemplatePass?: boolean
  mockTemplateAddress?: boolean
  mockTemplateOptOut?: boolean
}

// ============================================================================
// 1. DKIM 2048-bit & Domain Alignment Evaluator
// ============================================================================
async function evaluateDkim(
  domain: string,
  selector: string,
  opts?: {
    mock?: boolean | 'pass' | 'fail'
    mockDkimPass?: boolean
    mockDkimBitLength?: number
  }
): Promise<DkimCheckResult> {
  const normSelector = selector.trim() || 'default'
  const normDomain = domain.trim().toLowerCase()

  // Simulated / Mock handling
  if (opts?.mockDkimPass !== undefined || opts?.mock === 'pass' || opts?.mock === 'fail') {
    const shouldPass =
      opts?.mockDkimPass !== undefined
        ? opts.mockDkimPass
        : opts?.mock === 'pass'
    const bitLength = opts?.mockDkimBitLength ?? (shouldPass ? 2048 : 1024)
    const is2048 = bitLength >= 2048 && shouldPass

    if (is2048) {
      return {
        valid: true,
        aligned: true,
        selector: normSelector,
        keyBitLength: bitLength,
        is2048BitOrHigher: true,
        details: `DKIM ${bitLength}-bit key verified and aligned with domain ${normDomain}`,
      }
    } else {
      return {
        valid: false,
        aligned: shouldPass,
        selector: normSelector,
        keyBitLength: bitLength,
        is2048BitOrHigher: false,
        details: `DKIM key length must be >= 2048-bit (found: ${bitLength}-bit)`,
      }
    }
  }

  // Live DNS resolution
  const dkimHost = `${normSelector}._domainkey.${normDomain}`
  try {
    const rawRecords = await dnsPromises.resolveTxt(dkimHost)
    const recordText = rawRecords.map((chunk) => chunk.join('')).join('')

    const pMatch = recordText.match(/p=([a-zA-Z0-9+/=]+)/)
    if (!pMatch || !pMatch[1]) {
      return {
        valid: false,
        aligned: false,
        selector: normSelector,
        is2048BitOrHigher: false,
        details: `DKIM record at ${dkimHost} does not contain a public key (p=)`,
      }
    }

    const pubKeyBase64 = pMatch[1]
    let bitLength = 0

    try {
      const derBuf = Buffer.from(pubKeyBase64, 'base64')
      const pubKey = crypto.createPublicKey({
        key: derBuf,
        format: 'der',
        type: 'spki',
      })
      bitLength = pubKey.asymmetricKeyDetails?.modulusLength || 0
    } catch {
      // Fallback modulus estimation from DER/base64 length
      const derBytes = Buffer.from(pubKeyBase64, 'base64').length
      if (derBytes >= 270) {
        bitLength = 2048
      } else if (derBytes >= 140) {
        bitLength = 1024
      } else {
        bitLength = derBytes * 8
      }
    }

    const is2048 = bitLength >= 2048

    if (is2048) {
      return {
        valid: true,
        aligned: true,
        selector: normSelector,
        keyBitLength: bitLength,
        is2048BitOrHigher: true,
        details: `DKIM ${bitLength}-bit key verified and aligned with domain ${normDomain}`,
      }
    } else {
      return {
        valid: false,
        aligned: true,
        selector: normSelector,
        keyBitLength: bitLength,
        is2048BitOrHigher: false,
        details: `DKIM key length must be >= 2048-bit (found: ${bitLength}-bit)`,
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      valid: false,
      aligned: false,
      selector: normSelector,
      is2048BitOrHigher: false,
      details: `DKIM lookup failed for ${dkimHost}: ${msg}`,
    }
  }
}

// ============================================================================
// 2. DMARC Policy Evaluator (p=quarantine or p=reject required)
// ============================================================================
async function evaluateDmarc(
  domain: string,
  opts?: {
    mock?: boolean | 'pass' | 'fail'
    mockDmarcPolicy?: 'reject' | 'quarantine' | 'none' | 'missing'
  }
): Promise<DmarcCheckResult> {
  const normDomain = domain.trim().toLowerCase()

  // Simulated / Mock handling
  if (opts?.mockDmarcPolicy || opts?.mock === 'pass' || opts?.mock === 'fail') {
    const policy =
      opts?.mockDmarcPolicy ??
      (opts?.mock === 'pass' ? 'quarantine' : 'none')

    const isQuarantineOrReject = policy === 'quarantine' || policy === 'reject'
    if (isQuarantineOrReject) {
      return {
        valid: true,
        policy,
        isQuarantineOrReject: true,
        aligned: true,
        details: `DMARC policy verified (p=${policy}) for ${normDomain}`,
      }
    } else if (policy === 'none') {
      return {
        valid: false,
        policy: 'none',
        isQuarantineOrReject: false,
        aligned: true,
        details: 'DMARC policy must be quarantine or reject (found: none)',
      }
    } else {
      return {
        valid: false,
        policy: 'missing',
        isQuarantineOrReject: false,
        aligned: false,
        details: `DMARC record missing for domain ${normDomain}`,
      }
    }
  }

  // Live DNS resolution
  const dmarcHost = `_dmarc.${normDomain}`
  try {
    const rawRecords = await dnsPromises.resolveTxt(dmarcHost)
    const flatRecords = rawRecords.map((chunk) => chunk.join(''))
    const dmarcRecord = flatRecords.find((r) => /v\s*=\s*DMARC1/i.test(r))

    if (!dmarcRecord) {
      return {
        valid: false,
        policy: 'missing',
        isQuarantineOrReject: false,
        aligned: false,
        details: `DMARC record missing at ${dmarcHost}`,
      }
    }

    const pMatch =
      dmarcRecord.match(/;\s*p\s*=\s*([a-zA-Z]+)/i) ||
      dmarcRecord.match(/\bp\s*=\s*([a-zA-Z]+)/i)
    const rawPolicy = pMatch ? pMatch[1].toLowerCase() : 'none'

    if (rawPolicy === 'reject' || rawPolicy === 'quarantine') {
      return {
        valid: true,
        policy: rawPolicy,
        isQuarantineOrReject: true,
        aligned: true,
        details: `DMARC policy verified: p=${rawPolicy}`,
      }
    } else if (rawPolicy === 'none') {
      return {
        valid: false,
        policy: 'none',
        isQuarantineOrReject: false,
        aligned: true,
        details: 'DMARC policy must be quarantine or reject (found: none)',
      }
    } else {
      return {
        valid: false,
        policy: 'none',
        isQuarantineOrReject: false,
        aligned: false,
        details: `Unrecognized DMARC policy: p=${rawPolicy}`,
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      valid: false,
      policy: 'missing',
      isQuarantineOrReject: false,
      aligned: false,
      details: `DMARC lookup failed for ${dmarcHost}: ${msg}`,
    }
  }
}

// ============================================================================
// 3. PTR Forward-Confirms (FCrDNS) Evaluator
// ============================================================================
async function evaluatePtr(
  ip: string,
  domain: string,
  opts?: {
    mock?: boolean | 'pass' | 'fail'
    mockPtrPass?: boolean
  }
): Promise<PtrCheckResult> {
  const normIp = ip.trim()
  const normDomain = domain.trim().toLowerCase()

  // Simulated / Mock handling
  if (opts?.mockPtrPass !== undefined || opts?.mock === 'pass' || opts?.mock === 'fail') {
    const shouldPass =
      opts?.mockPtrPass !== undefined ? opts.mockPtrPass : opts?.mock === 'pass'

    if (shouldPass) {
      return {
        valid: true,
        forwardConfirms: true,
        ip: normIp || '198.51.100.1',
        hostname: `mail.${normDomain}`,
        details: 'PTR record forward-confirms (FCrDNS verified)',
      }
    } else {
      return {
        valid: false,
        forwardConfirms: false,
        ip: normIp || '198.51.100.1',
        hostname: 'unverified.inbound.local',
        details: 'PTR record does not forward-confirm (FCrDNS failed)',
      }
    }
  }

  // Live DNS Reverse & Forward Confirmed check
  if (!normIp || normIp === '127.0.0.1' || normIp === '::1' || normIp.startsWith('192.168.')) {
    // If running in development/local and no public IP given, report local bypass
    return {
      valid: true,
      forwardConfirms: true,
      ip: normIp || '127.0.0.1',
      hostname: `localhost`,
      details: 'PTR check skipped for local loopback address',
    }
  }

  try {
    const hostnames = await dnsPromises.reverse(normIp)
    if (!hostnames || hostnames.length === 0) {
      return {
        valid: false,
        forwardConfirms: false,
        ip: normIp,
        details: `No PTR record found for IP ${normIp}`,
      }
    }

    const hostname = hostnames[0]

    // Forward resolve back to IP
    const forwardIps = await dnsPromises.resolve4(hostname).catch(() => [])
    const forward6Ips = await dnsPromises.resolve6(hostname).catch(() => [])
    const allResolved = [...forwardIps, ...forward6Ips]

    const matches = allResolved.includes(normIp)
    if (matches) {
      return {
        valid: true,
        forwardConfirms: true,
        ip: normIp,
        hostname,
        details: `PTR ${normIp} -> ${hostname} forward-confirms back to ${normIp}`,
      }
    } else {
      return {
        valid: false,
        forwardConfirms: false,
        ip: normIp,
        hostname,
        details: `PTR ${normIp} -> ${hostname} does not forward-resolve back to ${normIp} (found: ${allResolved.join(', ') || 'none'})`,
      }
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      valid: false,
      forwardConfirms: false,
      ip: normIp,
      details: `PTR reverse lookup failed for ${normIp}: ${msg}`,
    }
  }
}

// ============================================================================
// 4. Mandatory Template Compliance Footer Evaluator
// ============================================================================
async function evaluateTemplateCompliance(
  bodyContent?: string,
  templateId?: number | string,
  campaignId?: number | string,
  opts?: {
    mock?: boolean | 'pass' | 'fail'
    mockTemplatePass?: boolean
    mockTemplateAddress?: boolean
    mockTemplateOptOut?: boolean
  }
): Promise<TemplateComplianceResult> {
  // Simulated / Mock handling
  if (
    opts?.mockTemplatePass !== undefined ||
    opts?.mockTemplateAddress !== undefined ||
    opts?.mockTemplateOptOut !== undefined ||
    opts?.mock === 'pass' ||
    opts?.mock === 'fail'
  ) {
    const hasAddress =
      opts?.mockTemplateAddress !== undefined
        ? opts.mockTemplateAddress
        : opts?.mockTemplatePass !== undefined
        ? opts.mockTemplatePass
        : opts?.mock === 'pass'

    const hasOptOut =
      opts?.mockTemplateOptOut !== undefined
        ? opts.mockTemplateOptOut
        : opts?.mockTemplatePass !== undefined
        ? opts.mockTemplatePass
        : opts?.mock === 'pass'

    const isValid = hasAddress && hasOptOut
    return {
      valid: isValid,
      hasPhysicalAddress: hasAddress,
      hasOptOut,
      details: isValid
        ? 'Template compliance footer verified: physical mailing address and opt-out link present'
        : `Template compliance footer missing: ${[!hasAddress && 'physical mailing address', !hasOptOut && 'opt-out / unsubscribe link'].filter(Boolean).join(' and ')}`,
    }
  }

  let textToInspect = bodyContent || ''

  // If no body supplied directly, fetch template or campaign from Listmonk
  if (!textToInspect.trim()) {
    if (templateId) {
      try {
        const tplRes = await listmonkRequest<{
          data?: { body?: string; html?: string }
          body?: string
        }>(`/api/templates/${templateId}`)
        textToInspect =
          tplRes?.data?.body || tplRes?.data?.html || tplRes?.body || ''
      } catch {
        // Fallback if template fetch fails
      }
    }

    if (!textToInspect.trim() && campaignId) {
      try {
        const campaign = await getCampaign(campaignId)
        textToInspect = campaign.body || campaign.alt_body || ''
        if (!textToInspect && campaign.template_id) {
          const tplRes = await listmonkRequest<{
            data?: { body?: string }
            body?: string
          }>(`/api/templates/${campaign.template_id}`)
          textToInspect = tplRes?.data?.body || tplRes?.body || ''
        }
      } catch {
        // Fallback
      }
    }
  }

  if (!textToInspect.trim()) {
    return {
      valid: false,
      hasPhysicalAddress: false,
      hasOptOut: false,
      details:
        'No template content or body provided for compliance footer verification',
    }
  }

  // a) Physical Mailing Address Check
  const addressTokenPatterns = [
    /\{\{\s*(?:address|Address|PhysicalAddress|physical_address|MailingAddress|mailing_address|SenderAddress|sender_address)\s*\}\}/i,
    /\[(?:address|physical_address|mailing_address|company_address)\]/i,
  ]

  const addressTextPatterns = [
    /\b\d{1,6}\s+[\w\s.,#-]+(?:street|st\b|avenue|ave\b|boulevard|blvd\b|road|rd\b|drive|dr\b|lane|ln\b|way\b|court|ct\b|pkwy\b|highway|hwy\b|suite|ste\b|apt\b)/i,
    /\b(?:p\.?o\.?\s*box|post\s+office\s+box)\s+\d+\b/i,
    /\b(?:postal\s*code|zip\s*code)\s*:?\s*\d{5}(?:-\d{4})?\b/i,
    /\b(?:physical\s+address|mailing\s+address)\b/i,
  ]

  const hasPhysicalAddress =
    addressTokenPatterns.some((pattern) => pattern.test(textToInspect)) ||
    addressTextPatterns.some((pattern) => pattern.test(textToInspect))

  // b) Opt-out / Unsubscribe Check
  const optOutTokenPatterns = [
    /\{\{\s*(?:UnsubscribeURL|unsubscribe_url|Unsubscribe|unsubscribe|Listmonk:Unsubscribe|listmonk:unsubscribe)\s*\}\}/i,
    /\[unsubscribe\]/i,
    /\{%\s*unsubscribe\s*%\}/i,
  ]

  const optOutLinkPatterns = [
    /href=["'][^"']*(?:unsubscribe|opt-?out)[^"']*["']/i,
    /<a[^>]*>(?:.*?\b(?:unsubscribe|opt-?out)\b.*?)<\/a>/i,
    /\b(?:unsubscribe|opt-?out)\b/i,
  ]

  const hasOptOut =
    optOutTokenPatterns.some((pattern) => pattern.test(textToInspect)) ||
    optOutLinkPatterns.some((pattern) => pattern.test(textToInspect))

  const valid = hasPhysicalAddress && hasOptOut
  const missingParts = [
    !hasPhysicalAddress && 'physical mailing address',
    !hasOptOut && 'opt-out / unsubscribe link or token',
  ].filter(Boolean)

  const details = valid
    ? 'Template compliance footer verified: physical mailing address and opt-out link present'
    : `Template compliance footer missing: ${missingParts.join(' and ')}`

  return {
    valid,
    hasPhysicalAddress,
    hasOptOut,
    details,
  }
}

// ============================================================================
// Route Handler: Preflight Verification (GET / POST)
// ============================================================================
async function handlePreflight(req: NextRequest, rawBody: PreflightRequestBody) {
  const body = stripMockOptions(rawBody)
  // 1. RBAC Check: require 'operator' role
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) {
    return auth.errorResponse
  }

  const domain = body.domain?.trim() || 'gateways.global'
  const selector = body.selector?.trim() || 'default'
  const ip =
    body.ip?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'

  // Evaluate the 4 compliance requirements in parallel
  const [dkim, dmarc, ptr, templateFooter] = await Promise.all([
    evaluateDkim(domain, selector, {
      mock: body.mock,
      mockDkimPass: body.mockDkimPass,
      mockDkimBitLength: body.mockDkimBitLength,
    }),
    evaluateDmarc(domain, {
      mock: body.mock,
      mockDmarcPolicy: body.mockDmarcPolicy,
    }),
    evaluatePtr(ip, domain, {
      mock: body.mock,
      mockPtrPass: body.mockPtrPass,
    }),
    evaluateTemplateCompliance(
      body.templateBody || body.body || body.html || body.content,
      body.templateId,
      body.campaignId,
      {
        mock: body.mock,
        mockTemplatePass: body.mockTemplatePass,
        mockTemplateAddress: body.mockTemplateAddress,
        mockTemplateOptOut: body.mockTemplateOptOut,
      }
    ),
  ])

  // Verify pass/fail per requirement
  const dkimPass = dkim.valid && dkim.is2048BitOrHigher && dkim.aligned
  const dmarcPass = dmarc.valid && dmarc.isQuarantineOrReject
  const ptrPass = ptr.valid && ptr.forwardConfirms
  const templatePass = templateFooter.valid

  const allPass = dkimPass && dmarcPass && ptrPass && templatePass
  const reasons: string[] = []

  if (!dkimPass) {
    reasons.push(
      dkim.details ||
        'DKIM key length must be >= 2048-bit and aligned with domain'
    )
  }
  if (!dmarcPass) {
    reasons.push(
      dmarc.details ||
        'DMARC policy must be quarantine or reject (found: none or missing)'
    )
  }
  if (!ptrPass) {
    reasons.push(
      ptr.details || 'PTR record does not forward-confirm (FCrDNS failed)'
    )
  }
  if (!templatePass) {
    reasons.push(
      templateFooter.details ||
        'Template compliance footer must include physical mailing address and opt-out link'
    )
  }

  const result: ExtendedPreflightResult = {
    ok: allPass,
    pass: allPass,
    domain,
    status: allPass ? 'pass' : 'fail',
    reasons,
    checks: {
      dkim,
      dmarc,
      ptr,
      templateFooter,
      dkim2048: {
        pass: dkimPass,
        details: dkim.details || (dkimPass ? 'DKIM 2048-bit aligned' : 'DKIM failed'),
      },
      dmarcPolicy: {
        pass: dmarcPass,
        details:
          dmarc.details || (dmarcPass ? `DMARC policy: ${dmarc.policy}` : 'DMARC failed'),
      },
      ptrForwardConfirms: {
        pass: ptrPass,
        details:
          ptr.details || (ptrPass ? 'PTR forward-confirms' : 'FCrDNS failed'),
      },
      templateComplianceFooter: {
        pass: templatePass,
        details:
          templateFooter.details ||
          (templatePass ? 'Compliance footer verified' : 'Footer failed'),
      },
    },
    timestamp: new Date().toISOString(),
  }

  if (!allPass) {
    return NextResponse.json(result, { status: 403 })
  }

  return NextResponse.json(result, { status: 200 })
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as PreflightRequestBody
    return await handlePreflight(req, body)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return NextResponse.json(
      { ok: false, pass: false, error: msg, reasons: [msg] },
      { status: 500 }
    )
  }
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const domain = url.searchParams.get('domain') || undefined
    const selector = url.searchParams.get('selector') || undefined
    const ip = url.searchParams.get('ip') || undefined
    const templateId = url.searchParams.get('templateId') || undefined
    const templateBody = url.searchParams.get('templateBody') || undefined
    const campaignId = url.searchParams.get('campaignId') || undefined

    const rawMock = url.searchParams.get('mock')
    const mock: boolean | 'pass' | 'fail' | undefined =
      rawMock === 'pass'
        ? 'pass'
        : rawMock === 'fail'
        ? 'fail'
        : rawMock === 'true'
        ? true
        : rawMock === 'false'
        ? false
        : undefined

    const mockDkimPass =
      url.searchParams.get('mockDkimPass') !== null
        ? url.searchParams.get('mockDkimPass') === 'true'
        : undefined

    const mockDmarcPolicy = (url.searchParams.get('mockDmarcPolicy') ||
      undefined) as PreflightRequestBody['mockDmarcPolicy']

    const mockPtrPass =
      url.searchParams.get('mockPtrPass') !== null
        ? url.searchParams.get('mockPtrPass') === 'true'
        : undefined

    const mockTemplatePass =
      url.searchParams.get('mockTemplatePass') !== null
        ? url.searchParams.get('mockTemplatePass') === 'true'
        : undefined

    const body: PreflightRequestBody = {
      domain,
      selector,
      ip,
      templateId,
      templateBody,
      campaignId,
      mock,
      mockDkimPass,
      mockDmarcPolicy,
      mockPtrPass,
      mockTemplatePass,
    }

    return await handlePreflight(req, body)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return NextResponse.json(
      { ok: false, pass: false, error: msg, reasons: [msg] },
      { status: 500 }
    )
  }
}
