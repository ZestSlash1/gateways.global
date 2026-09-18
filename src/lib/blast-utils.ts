/**
 * Blast & Campaign Utilities for gateways.global
 * Handles CSV parsing, Spintax resolution, and template variable interpolation.
 */

export interface ParsedLeadsResult {
  headers: string[]
  leads: Array<Record<string, string>>
  invalidCount: number
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Validates whether a given string is a plausible email address.
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false
  return EMAIL_REGEX.test(email.trim())
}

/**
 * Splits raw CSV text into rows and columns adhering to RFC 4180 rules.
 * Handles quoted fields, escaped quotes (""), and embedded commas/newlines.
 */
export function parseCsvRows(rawCsv: string): string[][] {
  if (!rawCsv || typeof rawCsv !== 'string') return []

  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false
  let i = 0

  while (i < rawCsv.length) {
    const char = rawCsv[i]
    const nextChar = rawCsv[i + 1]

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"'
          i += 2
          continue
        } else {
          inQuotes = false
          i++
          continue
        }
      } else {
        currentField += char
        i++
        continue
      }
    } else {
      if (char === '"') {
        inQuotes = true
        i++
        continue
      } else if (char === ',') {
        currentRow.push(currentField)
        currentField = ''
        i++
        continue
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++
        }
        currentRow.push(currentField)
        rows.push(currentRow)
        currentRow = []
        currentField = ''
        i++
        continue
      } else if (char === '\n') {
        currentRow.push(currentField)
        rows.push(currentRow)
        currentRow = []
        currentField = ''
        i++
        continue
      } else {
        currentField += char
        i++
        continue
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  return rows
}

/**
 * Parses raw CSV content into typed headers and sanitized leads.
 * Performs email syntax validation on 'email' or the first column.
 */
export function parseCsvLeads(rawCsv: string): ParsedLeadsResult {
  if (!rawCsv || typeof rawCsv !== 'string') {
    return { headers: [], leads: [], invalidCount: 0 }
  }

  const rawRows = parseCsvRows(rawCsv)

  // Filter out empty rows (lines containing only whitespace)
  const nonEmptyRows = rawRows.filter((row) =>
    row.some((col) => col.trim().length > 0)
  )

  if (nonEmptyRows.length === 0) {
    return { headers: [], leads: [], invalidCount: 0 }
  }

  // Extract and trim header row
  const headers = nonEmptyRows[0].map((h) => h.trim())

  if (nonEmptyRows.length === 1) {
    return { headers, leads: [], invalidCount: 0 }
  }

  // Detect email column: exact 'email', ends with 'email', includes 'email', or first column
  let emailHeader = headers.find((h) => {
    const lower = h.toLowerCase()
    return lower === 'email' || lower === 'recipient_email' || lower === 'recipient'
  })
  if (!emailHeader) {
    emailHeader = headers.find((h) => h.toLowerCase().includes('email'))
  }
  if (!emailHeader && headers.length > 0) {
    emailHeader = headers[0]
  }

  const leads: Array<Record<string, string>> = []
  let invalidCount = 0

  for (let r = 1; r < nonEmptyRows.length; r++) {
    const row = nonEmptyRows[r]
    const record: Record<string, string> = {}

    for (let c = 0; c < headers.length; c++) {
      const headerName = headers[c]
      record[headerName] = (row[c] ?? '').trim()
    }

    const emailValue = emailHeader ? (record[emailHeader] ?? '').trim() : ''

    if (isValidEmail(emailValue)) {
      record.email = emailValue
      leads.push(record)
    } else {
      invalidCount++
    }
  }

  return { headers, leads, invalidCount }
}

/**
 * Resolves nested spintax patterns like {Hi|{Hello|Hey}} and {Option A|Option B}.
 * Automatically protects double-brace tags {{var|fallback}} so their pipes are never
 * misidentified as spintax choices.
 * Preserves variable blocks like {firstName} or {{firstName}} without pipes.
 */
export function resolveSpintax(template: string): string {
  if (!template || typeof template !== 'string') return ''

  // Protect double-brace merge tags (e.g. {{firstName|friend}}) from spintax splitting
  const doubleBracePlaceholders: string[] = []
  const protectedTemplate = template.replace(/\{\{[^{}]*\}\}/g, (match) => {
    const placeholder = `__BLAST_DOUBLE_BRACE_${doubleBracePlaceholders.length}__`
    doubleBracePlaceholders.push(match)
    return placeholder
  })

  function parseBlock(str: string): string {
    let result = ''
    let i = 0

    while (i < str.length) {
      if (str[i] === '{') {
        let depth = 1
        let j = i + 1
        let hasPipeAtThisDepth = false

        while (j < str.length && depth > 0) {
          if (str[j] === '{') {
            depth++
          } else if (str[j] === '}') {
            depth--
            if (depth === 0) break
          } else if (str[j] === '|' && depth === 1) {
            hasPipeAtThisDepth = true
          }
          j++
        }

        if (depth === 0 && hasPipeAtThisDepth) {
          const inner = str.slice(i + 1, j)
          const options: string[] = []
          let optStart = 0
          let innerDepth = 0

          for (let k = 0; k < inner.length; k++) {
            if (inner[k] === '{') innerDepth++
            else if (inner[k] === '}') innerDepth--
            else if (inner[k] === '|' && innerDepth === 0) {
              options.push(inner.slice(optStart, k))
              optStart = k + 1
            }
          }
          options.push(inner.slice(optStart))

          const chosen = options[Math.floor(Math.random() * options.length)]
          result += parseBlock(chosen)
          i = j + 1
        } else if (depth === 0) {
          // Braces without pipe at top level (e.g. {firstName} or {{firstName}})
          const inner = str.slice(i + 1, j)
          result += '{' + parseBlock(inner) + '}'
          i = j + 1
        } else {
          // Unmatched '{'
          result += str[i]
          i++
        }
      } else {
        result += str[i]
        i++
      }
    }

    return result
  }

  const resolved = parseBlock(protectedTemplate)

  // Restore double-brace placeholders
  return resolved.replace(/__BLAST_DOUBLE_BRACE_(\d+)__/g, (_, idx) => {
    return doubleBracePlaceholders[Number(idx)] ?? _
  })
}

/**
 * Replaces {{key}} and {key} tags with corresponding lead values.
 * Supports inline fallbacks strictly via double braces (e.g. {{firstName|friend}}),
 * while single braces are restricted to simple identifiers ({key}) to avoid any collision
 * with spintax syntax ({Hi|Hello}).
 * Gracefully falls back to empty string without throwing or printing "undefined" for missing keys.
 */
export function interpolateVariables(
  template: string,
  data: Record<string, string> = {},
  defaultFallback: string = ''
): string {
  if (!template || typeof template !== 'string') return ''
  const safeData = data || {}

  const findValue = (rawKey: string): string | undefined => {
    const key = rawKey.trim()
    if (safeData[key] !== undefined && safeData[key] !== null) {
      return String(safeData[key])
    }

    // Case-insensitive match
    const lowerKey = key.toLowerCase()
    for (const [k, v] of Object.entries(safeData)) {
      if (k.toLowerCase() === lowerKey && v !== undefined && v !== null) {
        return String(v)
      }
    }

    // Normalized match (ignoring spaces, dashes, underscores)
    const normKey = lowerKey.replace(/[\s_-]/g, '')
    for (const [k, v] of Object.entries(safeData)) {
      const normK = k.toLowerCase().replace(/[\s_-]/g, '')
      if (normK === normKey && v !== undefined && v !== null) {
        return String(v)
      }
    }

    return undefined
  }

  // 1. Double curly braces: {{key}} or {{key|fallback}}
  let result = template.replace(
    /\{\{\s*([^{}|]+)(?:\|([^{}]*))?\s*\}\}/g,
    (_, keyName, fallbackVal) => {
      const val = findValue(keyName)
      if (val !== undefined) return val
      if (fallbackVal !== undefined) return fallbackVal.trim()
      return defaultFallback
    }
  )

  // 2. Single curly braces: {key} (strictly identifier tokens without pipes, avoiding spintax {A|B})
  result = result.replace(
    /\{([a-zA-Z_][a-zA-Z0-9_.-]*)\}/g,
    (_, keyName) => {
      const val = findValue(keyName)
      if (val !== undefined) return val
      return defaultFallback
    }
  )

  return result
}

/**
 * Extracts unique variable tag names from a template string.
 * Supports double-brace tags {{key}} / {{key|fallback}} and single-brace identifiers {key}.
 */
export function extractVariables(template: string): string[] {
  if (!template || typeof template !== 'string') return []
  const vars = new Set<string>()

  const doubleMatches = template.matchAll(/\{\{\s*([^{}|]+)(?:\|[^{}]*)?\s*\}\}/g)
  for (const match of doubleMatches) {
    if (match[1]) vars.add(match[1].trim())
  }

  // Strictly single-brace identifiers without pipes
  const singleMatches = template.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_.-]*)\}/g)
  for (const match of singleMatches) {
    if (match[1]) vars.add(match[1].trim())
  }

  return Array.from(vars)
}
