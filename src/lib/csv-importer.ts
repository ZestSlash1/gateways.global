import * as XLSX from 'xlsx'

/**
 * `invalid-syntax` and `duplicate` are determined locally (no network needed).
 * `likely-typo-domain`, `no-mail-server`, and `already-suppressed` require a
 * server round-trip (DNS resolution, suppression lookup) and are applied by
 * `applyDomainAudit` after the initial local parse - see design.md.
 */
export type ContactStatus =
  | 'valid'
  | 'invalid-syntax'
  | 'duplicate'
  | 'likely-typo-domain'
  | 'no-mail-server'
  | 'already-suppressed'

export interface ContactRecord {
  id: string
  email: string
  firstName?: string
  lastName?: string
  phone?: string
  company?: string
  state?: string
  status: ContactStatus
  typoOf?: string
  engagementTier: 'High' | 'Medium' | 'Inactive'
}

export interface ParseResult {
  total: number
  valid: number
  invalidSyntax: number
  duplicates: number
  likelyTypoDomain: number
  noMailServer: number
  alreadySuppressed: number
  contacts: ContactRecord[]
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Shared validation/dedup pass over already-split rows (array-of-arrays),
 * used by both the delimited-text path and the XLSX path so parsing logic
 * stays in one place.
 */
function buildResultFromRows(rows: string[][]): ParseResult {
  const nonEmptyRows = rows.filter((row) => row.some((cell) => (cell ?? '').toString().trim().length > 0))

  if (nonEmptyRows.length === 0) {
    return emptyParseResult()
  }

  const headerTokens = nonEmptyRows[0].map((h) => (h ?? '').toString().trim().toLowerCase().replace(/['"]/g, ''))
  const emailIdx = headerTokens.findIndex((h) => h.includes('email') || h.includes('mail'))
  const firstNameIdx = headerTokens.findIndex((h) => h.includes('first') || h.includes('fname'))
  const lastNameIdx = headerTokens.findIndex((h) => h.includes('last') || h.includes('lname'))
  const phoneIdx = headerTokens.findIndex((h) => h.includes('phone') || h.includes('tel') || h.includes('cell'))
  const companyIdx = headerTokens.findIndex((h) => h.includes('company') || h.includes('org'))

  const seenEmails = new Set<string>()
  const contacts: ContactRecord[] = []
  let validCount = 0
  let invalidCount = 0
  let duplicateCount = 0

  // If a recognizable header exists, skip row 0; otherwise treat row 0 as data.
  const startIdx = emailIdx !== -1 ? 1 : 0

  for (let i = startIdx; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i].map((c) => (c ?? '').toString().trim().replace(/^['"]|['"]$/g, ''))
    const emailCandidate = emailIdx !== -1 ? cols[emailIdx] : cols[0]

    if (!emailCandidate) continue

    const cleanEmail = emailCandidate.toLowerCase().trim()

    if (!EMAIL_REGEX.test(cleanEmail)) {
      invalidCount++
      contacts.push({
        id: `contact-${i}`,
        email: cleanEmail,
        status: 'invalid-syntax',
        engagementTier: 'Inactive',
      })
      continue
    }

    if (seenEmails.has(cleanEmail)) {
      duplicateCount++
      contacts.push({
        id: `contact-${i}`,
        email: cleanEmail,
        status: 'duplicate',
        engagementTier: 'Inactive',
      })
      continue
    }

    seenEmails.add(cleanEmail)
    validCount++

    contacts.push({
      id: `contact-${i}`,
      email: cleanEmail,
      firstName: firstNameIdx !== -1 ? cols[firstNameIdx] : undefined,
      lastName: lastNameIdx !== -1 ? cols[lastNameIdx] : undefined,
      phone: phoneIdx !== -1 ? cols[phoneIdx] : undefined,
      company: companyIdx !== -1 ? cols[companyIdx] : undefined,
      status: 'valid',
      engagementTier: 'Medium',
    })
  }

  return {
    total: nonEmptyRows.length - startIdx,
    valid: validCount,
    invalidSyntax: invalidCount,
    duplicates: duplicateCount,
    likelyTypoDomain: 0,
    noMailServer: 0,
    alreadySuppressed: 0,
    contacts,
  }
}

function emptyParseResult(): ParseResult {
  return {
    total: 0,
    valid: 0,
    invalidSyntax: 0,
    duplicates: 0,
    likelyTypoDomain: 0,
    noMailServer: 0,
    alreadySuppressed: 0,
    contacts: [],
  }
}

/**
 * Parses delimited text content (CSV, TSV, or plain-text one-per-line lists).
 */
export function parseAndValidateContacts(rawContent: string): ParseResult {
  const lines = rawContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return emptyParseResult()
  }

  const firstLine = lines[0]
  let delimiter = ','
  if (firstLine.includes('\t')) delimiter = '\t'
  else if (!firstLine.includes(',') && firstLine.includes(';')) delimiter = ';'

  const rows = lines.map((line) => line.split(delimiter))
  return buildResultFromRows(rows)
}

/**
 * Parses a real Excel workbook (.xlsx/.xls) from its raw bytes using the
 * first sheet. Excel files are a binary/zip format, not text — feeding them
 * through the text-splitting path above produces garbage.
 */
export function parseWorkbook(buffer: ArrayBuffer): ParseResult {
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    return emptyParseResult()
  }

  const sheet = workbook.Sheets[firstSheetName]
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  })

  return buildResultFromRows(rows)
}

const EXCEL_EXTENSIONS = /\.(xlsx|xls)$/i

/**
 * Reads a File (from a file input) and parses it as either a real Excel
 * workbook or delimited text, based on its extension, returning the same
 * ParseResult shape either way.
 */
export function parseContactsFile(file: File): Promise<ParseResult> {
  const isExcel = EXCEL_EXTENSIONS.test(file.name)

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'))

    if (isExcel) {
      reader.onload = (event) => {
        try {
          const buffer = event.target?.result as ArrayBuffer
          resolve(parseWorkbook(buffer))
        } catch (err) {
          reject(err)
        }
      }
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = (event) => {
        try {
          const content = event.target?.result as string
          resolve(parseAndValidateContacts(content))
        } catch (err) {
          reject(err)
        }
      }
      reader.readAsText(file)
    }
  })
}

/**
 * Runs the server-side domain audit (MX resolution, typo-domain matching,
 * suppression cross-check - see src/app/api/leads/preflight/route.ts) against
 * every row a local parse classified 'valid', and reclassifies rows that
 * fail one of those checks. Domain-level checks run once per distinct
 * domain, not once per row (spec: "Domain-level checks run once per distinct
 * domain, not once per row").
 *
 * Precedence when a row trips more than one domain-level flag: suppression
 * wins over no-mail-server wins over typo-domain, matching the spec's
 * "already-suppressed ... independent of whether it also passes syntax and
 * domain checks" - a suppressed address is suppressed regardless of what
 * else is also wrong with its domain.
 */
export async function applyDomainAudit(
  result: ParseResult,
  suppressionDomain = 'gateways.global'
): Promise<ParseResult> {
  const validContacts = result.contacts.filter((c) => c.status === 'valid')
  if (validContacts.length === 0) {
    return result
  }

  const distinctDomains = Array.from(
    new Set(validContacts.map((c) => c.email.split('@')[1]).filter(Boolean))
  )

  const res = await fetch('/api/leads/preflight', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      domains: distinctDomains,
      emails: validContacts.map((c) => c.email),
      suppressionDomain,
    }),
  })

  if (!res.ok) {
    throw new Error(`Domain audit request failed: ${res.status}`)
  }

  const data: {
    results: { domain: string; mailServerStatus: 'ok' | 'no-mail-server'; isTypoDomain: boolean; typoOf?: string }[]
    suppressed: { email: string; reason: string }[]
  } = await res.json()

  const domainStatus = new Map(data.results.map((r) => [r.domain, r]))
  const suppressedEmails = new Set(data.suppressed.map((s) => s.email.toLowerCase()))

  let likelyTypoDomain = 0
  let noMailServer = 0
  let alreadySuppressed = 0
  let stillValid = 0

  const contacts = result.contacts.map((contact) => {
    if (contact.status !== 'valid') return contact

    const domain = contact.email.split('@')[1]
    const domainInfo = domainStatus.get(domain)

    if (suppressedEmails.has(contact.email.toLowerCase())) {
      alreadySuppressed++
      return { ...contact, status: 'already-suppressed' as const }
    }

    if (domainInfo?.mailServerStatus === 'no-mail-server') {
      noMailServer++
      return { ...contact, status: 'no-mail-server' as const }
    }

    if (domainInfo?.isTypoDomain) {
      likelyTypoDomain++
      return { ...contact, status: 'likely-typo-domain' as const, typoOf: domainInfo.typoOf }
    }

    stillValid++
    return contact
  })

  return {
    ...result,
    valid: stillValid,
    likelyTypoDomain,
    noMailServer,
    alreadySuppressed,
    contacts,
  }
}
