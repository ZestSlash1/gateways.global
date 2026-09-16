import * as XLSX from 'xlsx'

export interface ContactRecord {
  id: string
  email: string
  firstName?: string
  lastName?: string
  phone?: string
  company?: string
  state?: string
  status: 'valid' | 'invalid' | 'duplicate'
  engagementTier: 'High' | 'Medium' | 'Inactive'
}

export interface ParseResult {
  total: number
  valid: number
  invalid: number
  duplicates: number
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
    return { total: 0, valid: 0, invalid: 0, duplicates: 0, contacts: [] }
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
        status: 'invalid',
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
    invalid: invalidCount,
    duplicates: duplicateCount,
    contacts,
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
    return { total: 0, valid: 0, invalid: 0, duplicates: 0, contacts: [] }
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
    return { total: 0, valid: 0, invalid: 0, duplicates: 0, contacts: [] }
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
