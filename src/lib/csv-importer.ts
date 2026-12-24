import * as XLSX from 'xlsx'

/**
 * `invalid-syntax` and `duplicate` are determined locally (no network needed).
 * `likely-typo-domain`, `no-mail-server`, and `already-suppressed` require a
 * server round-trip (DNS resolution, suppression lookup) and are applied by
 * `applyDomainAudit` after the initial local parse - see design.md.
 */
export type ContactStatus =
  | 'valid'
  | 'deliverable'
  | 'risky'
  | 'undeliverable'
  | 'unverifiable'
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
  bounceReason?: string
  isCatchAll?: boolean
  isDisposable?: boolean
  isRoleAccount?: boolean
  typoOf?: string
  engagementTier: 'High' | 'Medium' | 'Inactive'
}

export interface ParseResult {
  total: number
  valid: number
  deliverable: number
  risky: number
  undeliverable: number
  unverifiable: number
  invalidSyntax: number
  duplicates: number
  likelyTypoDomain: number
  noMailServer: number
  alreadySuppressed: number
  reacherActive?: boolean
  contacts: ContactRecord[]
}

export interface AuditProgress {
  completed: number
  total: number
  percent: number
  estimatedSecondsRemaining: number | null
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
  // A headerless Gmail/Hotmail address contains "mail" too.
  const headerEmail = headerTokens.some(h => h.includes('@')) ? -1 : headerTokens.findIndex(h =>
    /^(?:(?:work|business|contact|personal|primary|home|recipient|customer|office|lead|official)\s*)?e?mail(?:address|id|1)?$/i.test(h.replace(/[\s._-]/g, '')))
  const emailIdx = headerEmail >= 0 ? headerEmail : nonEmptyRows.slice(0, 20)
    .find(row => row.some(cell => cell?.includes('@')))?.findIndex(cell => cell?.includes('@')) ?? 0
  const firstNameIdx = headerEmail < 0 ? -1 : headerTokens.findIndex((h) => h.includes('first') || h.includes('fname'))
  const lastNameIdx = headerEmail < 0 ? -1 : headerTokens.findIndex((h) => h.includes('last') || h.includes('lname'))
  const phoneIdx = headerEmail < 0 ? -1 : headerTokens.findIndex((h) => h.includes('phone') || h.includes('tel') || h.includes('cell'))
  const companyIdx = headerEmail < 0 ? -1 : headerTokens.findIndex((h) => h.includes('company') || h.includes('org'))

  const seenEmails = new Set<string>()
  const contacts: ContactRecord[] = []
  let validCount = 0
  let invalidCount = 0
  let duplicateCount = 0

  // If a recognizable header exists, skip row 0; otherwise treat row 0 as data.
  const startIdx = headerEmail >= 0 ? 1 : 0

  for (let i = startIdx; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i].map((c) => (c ?? '').toString().trim().replace(/^['"]|['"]$/g, ''))
    const emailCandidate = cols[emailIdx]

    if (!emailCandidate) continue

    const cleanEmail = (emailCandidate.match(/^[^<>]*<([^<>]+)>$/)?.[1] ?? emailCandidate).toLowerCase().trim()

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
    deliverable: 0,
    risky: 0,
    undeliverable: 0,
    unverifiable: 0,
    invalidSyntax: invalidCount,
    duplicates: duplicateCount,
    likelyTypoDomain: 0,
    noMailServer: 0,
    alreadySuppressed: 0,
    reacherActive: false,
    contacts,
  }
}

function emptyParseResult(): ParseResult {
  return {
    total: 0,
    valid: 0,
    deliverable: 0,
    risky: 0,
    undeliverable: 0,
    unverifiable: 0,
    invalidSyntax: 0,
    duplicates: 0,
    likelyTypoDomain: 0,
    noMailServer: 0,
    alreadySuppressed: 0,
    reacherActive: false,
    contacts: [],
  }
}


/**
 * Parses delimited text content (CSV, TSV, or plain-text one-per-line lists).
 */
export function parseAndValidateContacts(rawContent: string): ParseResult {
  const text = rawContent.replace(/^\uFEFF/, '').trim()
  if (!text) return emptyParseResult()
  const book = XLSX.read(text, { type: 'string', raw: true })
  const sheet = book.Sheets[book.SheetNames[0]]
  if (!sheet) return emptyParseResult()
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '', raw: false, blankrows: false })
  return buildResultFromRows(rows)
}

export interface SheetMeta {
  name: string
  rowCount: number
}

export interface WorkbookParseResult extends ParseResult {
  sheetNames: string[]
  sheets: SheetMeta[]
  activeSheet: string
}

export interface ParseWorkbookOptions {
  sheetIndex?: number
  sheetName?: string
  fileName?: string
}

/**
 * Parses a real Excel workbook (.xlsx/.xls) from its raw bytes.
 * Handles Excel filtered lists (skips hidden rows), prunes phantom empty rows,
 * and supports multi-sheet workbooks with metadata and smart auto-selection.
 */
export function parseWorkbook(
  buffer: ArrayBuffer,
  options: ParseWorkbookOptions = {}
): WorkbookParseResult {
  const workbook = XLSX.read(buffer, { type: 'array', cellStyles: true })
  const sheetNames = workbook.SheetNames || []

  if (sheetNames.length === 0) {
    return {
      ...emptyParseResult(),
      sheetNames: [],
      sheets: [],
      activeSheet: '',
    }
  }

  // Calculate metadata for each sheet
  const sheets: SheetMeta[] = sheetNames.map((name) => {
    const s = workbook.Sheets[name]
    if (!s || !s['!ref']) return { name, rowCount: 0 }
    const r = XLSX.utils.decode_range(s['!ref'])
    return { name, rowCount: Math.max(0, r.e.r - r.s.r) }
  })

  // Determine active sheet
  let targetSheetName = sheetNames[0]
  if (options.sheetName && sheetNames.includes(options.sheetName)) {
    targetSheetName = options.sheetName
  } else if (
    options.sheetIndex !== undefined &&
    options.sheetIndex >= 0 &&
    options.sheetIndex < sheetNames.length
  ) {
    targetSheetName = sheetNames[options.sheetIndex]
  } else {
    // Smart sheet auto-selection:
    // 1. If filename contains '1k' or '1000', prioritize a sheet with ~1,000 rows (200..2500)
    const isOneKFile = Boolean(options.fileName && /1k|1000/i.test(options.fileName))
    if (isOneKFile) {
      const match1k = sheets.find((s) => s.rowCount >= 200 && s.rowCount <= 2500)
      if (match1k) targetSheetName = match1k.name
    }

    // 2. If target is still default and we have a curated list (< 5,000) alongside a raw dump (> 10,000)
    if (targetSheetName === sheetNames[0] && sheets.length > 1) {
      const curated = sheets.find((s) => s.rowCount >= 50 && s.rowCount <= 5000)
      const massive = sheets.find((s) => s.rowCount >= 10000)
      if (curated && massive && sheets[0].rowCount >= 10000) {
        targetSheetName = curated.name
      }
    }
  }

  const sheet = workbook.Sheets[targetSheetName]
  if (!sheet || !sheet['!ref']) {
    return {
      ...emptyParseResult(),
      sheetNames,
      sheets,
      activeSheet: targetSheetName,
    }
  }

  const range = XLSX.utils.decode_range(sheet['!ref'])
  const rowProps = sheet['!rows'] || []
  const rows: string[][] = []

  for (let r = range.s.r; r <= range.e.r; r++) {
    // If the row is hidden (e.g. by an Excel filter or manual hide), skip it
    if (rowProps[r]?.hidden) {
      continue
    }

    const rowData: string[] = []
    let hasContent = false

    for (let c = range.s.c; c <= range.e.c; c++) {
      const cellAddress = XLSX.utils.encode_cell({ r, c })
      const cell = sheet[cellAddress]
      const cellVal = (cell?.w ?? cell?.v ?? '').toString().trim()
      rowData.push(cellVal)
      if (cellVal.length > 0) {
        hasContent = true
      }
    }

    if (hasContent) {
      rows.push(rowData)
    }
  }

  const result = buildResultFromRows(rows)
  return {
    ...result,
    sheetNames,
    sheets,
    activeSheet: targetSheetName,
  }
}

const EXCEL_EXTENSIONS = /\.(xlsx|xls)$/i

/**
 * Reads a File (from a file input) and parses it as either a real Excel
 * workbook or delimited text, based on its extension, returning the same
 * ParseResult shape either way. Supports sheet selection for Excel files.
 */
export function parseContactsFile(
  file: File,
  options: ParseWorkbookOptions = {}
): Promise<WorkbookParseResult> {
  const isExcel = EXCEL_EXTENSIONS.test(file.name)

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'))

    if (isExcel) {
      reader.onload = (event) => {
        try {
          const buffer = event.target?.result as ArrayBuffer
          resolve(parseWorkbook(buffer, { fileName: file.name, ...options }))
        } catch (err) {
          reject(err)
        }
      }
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = (event) => {
        try {
          const content = event.target?.result as string
          const result = parseAndValidateContacts(content)
          resolve({
            ...result,
            sheetNames: ['CSV Data'],
            sheets: [{ name: 'CSV Data', rowCount: result.total }],
            activeSheet: 'CSV Data',
          })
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
 * Campaigns use verifyMailboxes=false followed by a cache-only verdict lookup.
 */
export async function applyDomainAudit(
  result: ParseResult,
  suppressionDomain = 'gateways.global',
  onProgress?: (progress: AuditProgress) => void,
  batchSize = 500,
  options: { verifyMailboxes?: boolean } = {}
): Promise<ParseResult> {
  const verifyMailboxes = options.verifyMailboxes ?? true
  const validContacts = result.contacts.filter((c) => c.status === 'valid')
  if (validContacts.length === 0) {
    if (onProgress) {
      onProgress({ completed: 0, total: 0, percent: 100, estimatedSecondsRemaining: 0 })
    }
    return result
  }

  if (onProgress) {
    onProgress({ completed: 0, total: validContacts.length, percent: 0, estimatedSecondsRemaining: null })
  }

  const allDomainResults: { domain: string; mailServerStatus: 'ok' | 'no-mail-server'; isTypoDomain: boolean; typoOf?: string }[] = []
  const allSuppressed: { email: string; reason: string }[] = []
  const allMailboxVerifications: {
    email: string
    reachability: 'safe' | 'risky' | 'invalid' | 'unknown'
    isDeliverable: boolean
    isCatchAll: boolean
    isDisposable: boolean
    isRoleAccount: boolean
    bounceReason: string
  }[] = []
  let reacherActive = false

  const startTime = Date.now()

  for (let i = 0; i < validContacts.length; i += batchSize) {
    const chunk = validContacts.slice(i, i + batchSize)
    const distinctDomains = Array.from(
      new Set(chunk.map((c) => c.email.split('@')[1]).filter(Boolean))
    )

    const request = () =>
      fetch('/api/leads/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domains: distinctDomains,
          emails: chunk.map((c) => c.email),
          suppressionDomain,
          verifyMailboxes,
        }),
      })

    // One retry, so a single dropped request doesn't throw away a long run.
    let res = await request().catch(() => null)
    if (!res?.ok) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      res = await request().catch(() => null)
    }

    if (!res?.ok) {
      throw new Error(`Domain audit request failed: ${res?.status ?? 'network error'}`)
    }

    const data: {
      results: { domain: string; mailServerStatus: 'ok' | 'no-mail-server'; isTypoDomain: boolean; typoOf?: string }[]
      suppressed: { email: string; reason: string }[]
      mailboxVerifications?: {
        email: string
        reachability: 'safe' | 'risky' | 'invalid' | 'unknown'
        isDeliverable: boolean
        isCatchAll: boolean
        isDisposable: boolean
        isRoleAccount: boolean
        bounceReason: string
      }[]
      reacherActive?: boolean
    } = await res.json()

    if (!Array.isArray(data.results) || !Array.isArray(data.suppressed)) {
      throw new Error('Incomplete domain or suppression audit. Retry before using the list.')
    }
    const answered = new Set(data.results.filter(row => row.mailServerStatus === 'ok' || row.mailServerStatus === 'no-mail-server').map(row => row.domain))
    if (distinctDomains.some(domain => !answered.has(domain))) throw new Error('Missing domain checks. Retry before using the list.')
    allDomainResults.push(...data.results)
    allSuppressed.push(...data.suppressed)
    if (data.mailboxVerifications) allMailboxVerifications.push(...data.mailboxVerifications)
    if (data.reacherActive) reacherActive = true

    const completed = Math.min(i + chunk.length, validContacts.length)
    const percent = Math.round((completed / validContacts.length) * 100)
    const elapsedSeconds = (Date.now() - startTime) / 1000
    const remaining = validContacts.length - completed
    let estimatedSecondsRemaining: number | null = null

    if (completed === validContacts.length) {
      estimatedSecondsRemaining = 0
    } else if (elapsedSeconds > 0 && completed > 0) {
      const rate = completed / elapsedSeconds
      estimatedSecondsRemaining = Math.max(1, Math.ceil(remaining / rate))
    }

    if (onProgress) {
      onProgress({
        completed,
        total: validContacts.length,
        percent,
        estimatedSecondsRemaining,
      })
    }
  }

  const domainStatus = new Map(allDomainResults.map((r) => [r.domain, r]))
  const suppressedEmails = new Set(allSuppressed.map((s) => s.email.toLowerCase()))
  const mailboxMap = new Map(allMailboxVerifications.map((m) => [m.email.toLowerCase(), m]))

  let likelyTypoDomain = 0
  let noMailServer = 0
  let alreadySuppressed = 0
  let deliverable = 0
  let risky = 0
  let undeliverable = 0
  let unverifiable = 0
  let stillValid = 0

  const contacts = result.contacts.map((contact) => {
    if (contact.status !== 'valid') return contact

    const domain = contact.email.split('@')[1]
    const domainInfo = domainStatus.get(domain)

    if (suppressedEmails.has(contact.email.toLowerCase())) {
      alreadySuppressed++
      return { ...contact, status: 'already-suppressed' as const, bounceReason: 'Previously bounced or unsubscribed' }
    }

    if (domainInfo?.mailServerStatus === 'no-mail-server') {
      noMailServer++
      return { ...contact, status: 'no-mail-server' as const, bounceReason: 'Domain has no MX records' }
    }

    if (domainInfo?.isTypoDomain) {
      likelyTypoDomain++
      return {
        ...contact,
        status: 'likely-typo-domain' as const,
        typoOf: domainInfo.typoOf,
        bounceReason: domainInfo.typoOf ? `Likely typo of ${domainInfo.typoOf}` : 'Typo domain',
      }
    }

    const mb = mailboxMap.get(contact.email.toLowerCase())
    if (mb) {
      if (mb.reachability === 'safe') {
        deliverable++
        stillValid++
        return {
          ...contact,
          status: 'deliverable' as const,
          bounceReason: mb.bounceReason,
          isCatchAll: mb.isCatchAll,
          isDisposable: mb.isDisposable,
          isRoleAccount: mb.isRoleAccount,
        }
      } else if (mb.reachability === 'risky') {
        risky++
        return {
          ...contact,
          status: 'risky' as const,
          bounceReason: mb.bounceReason,
          isCatchAll: mb.isCatchAll,
          isDisposable: mb.isDisposable,
          isRoleAccount: mb.isRoleAccount,
        }
      } else if (mb.reachability === 'invalid') {
        undeliverable++
        return {
          ...contact,
          status: 'undeliverable' as const,
          bounceReason: mb.bounceReason,
          isCatchAll: mb.isCatchAll,
          isDisposable: mb.isDisposable,
          isRoleAccount: mb.isRoleAccount,
        }
      } else {
        unverifiable++
        stillValid++
        return {
          ...contact,
          status: 'unverifiable' as const,
          bounceReason: mb.bounceReason,
          isCatchAll: mb.isCatchAll,
          isDisposable: mb.isDisposable,
          isRoleAccount: mb.isRoleAccount,
        }
      }
    }

    stillValid++
    return contact
  })

  return {
    ...result,
    valid: stillValid,
    deliverable,
    risky,
    undeliverable,
    unverifiable,
    likelyTypoDomain,
    noMailServer,
    alreadySuppressed,
    reacherActive,
    contacts,
  }
}

export function buildCleanedSheetData(contacts: ContactRecord[]): Record<string, string>[] {
  return contacts.map((c) => {
    let verificationStatus = 'Valid'
    let safeToSend: 'YES' | 'NO' | 'RISKY' = 'YES'
    let bounceReason = c.bounceReason || 'Passed preflight'

    switch (c.status) {
      case 'deliverable':
        verificationStatus = 'Deliverable'
        safeToSend = 'YES'
        bounceReason = c.bounceReason || 'Mailbox confirmed'
        break
      case 'risky':
        verificationStatus = 'Risky'
        safeToSend = 'RISKY'
        bounceReason = c.bounceReason || (c.isCatchAll ? 'Catch-all domain' : 'Role-based account')
        break
      case 'undeliverable':
        verificationStatus = 'Undeliverable'
        safeToSend = 'NO'
        bounceReason = c.bounceReason || 'Mailbox does not exist (550)'
        break
      case 'unverifiable':
        verificationStatus = 'Unverifiable'
        safeToSend = 'RISKY'
        bounceReason = c.bounceReason || 'Connection timed out or blocked'
        break
      case 'invalid-syntax':
        verificationStatus = 'Invalid Syntax'
        safeToSend = 'NO'
        bounceReason = 'Malformed email format'
        break
      case 'duplicate':
        verificationStatus = 'Duplicate'
        safeToSend = 'NO'
        bounceReason = 'Duplicate email in file'
        break
      case 'likely-typo-domain':
        verificationStatus = 'Typo Domain'
        safeToSend = 'NO'
        bounceReason = c.typoOf ? `Likely typo of ${c.typoOf}` : 'Suspicious domain name'
        break
      case 'no-mail-server':
        verificationStatus = 'No Mail Server'
        safeToSend = 'NO'
        bounceReason = 'Domain has no MX records'
        break
      case 'already-suppressed':
        verificationStatus = 'Suppressed'
        safeToSend = 'NO'
        bounceReason = 'Previous bounce or unsubscribe'
        break
      case 'valid':
      default:
        verificationStatus = 'Valid'
        safeToSend = 'YES'
        bounceReason = c.bounceReason || 'Passed preflight'
        break
    }

    return {
      'Email': c.email,
      'First Name': c.firstName || '',
      'Last Name': c.lastName || '',
      'Company': c.company || '',
      'Phone': c.phone || '',
      'Verification Status': verificationStatus,
      'Bounce Risk Reason': bounceReason,
      'Safe to Send': safeToSend,
      'Engagement Tier': c.engagementTier,
    }
  })
}

export function buildCleanedWorkbook(contacts: ContactRecord[]): XLSX.WorkBook {
  const data = buildCleanedSheetData(contacts)
  const worksheet = XLSX.utils.json_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Cleaned Contacts')
  return workbook
}

export function exportCleanedWorkbook(contacts: ContactRecord[], originalFilename = 'contacts.xlsx'): void {
  const workbook = buildCleanedWorkbook(contacts)
  const baseName = originalFilename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_')
  const dateStr = new Date().toISOString().slice(0, 10)
  const filename = `cleaned_${baseName || 'leads'}_${dateStr}.xlsx`

  if (typeof window !== 'undefined') {
    XLSX.writeFile(workbook, filename)
  }
}
