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

export function parseAndValidateContacts(rawContent: string): ParseResult {
  const lines = rawContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return { total: 0, valid: 0, invalid: 0, duplicates: 0, contacts: [] }
  }

  // Detect delimiter (, or \t or ;)
  const firstLine = lines[0]
  let delimiter = ','
  if (firstLine.includes('\t')) delimiter = '\t'
  else if (firstLine.includes(';')) delimiter = ';'

  const headerTokens = lines[0].split(delimiter).map((h) => h.trim().toLowerCase().replace(/['"]/g, ''))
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

  // If header exists, skip index 0
  const startIdx = emailIdx !== -1 ? 1 : 0

  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^['"]|['"]$/g, ''))
    const emailCandidate = emailIdx !== -1 ? cols[emailIdx] : cols[0]

    if (!emailCandidate) continue

    const cleanEmail = emailCandidate.toLowerCase().trim()
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    if (!emailRegex.test(cleanEmail)) {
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
      engagementTier: Math.random() > 0.4 ? 'High' : 'Medium',
    })
  }

  return {
    total: lines.length - startIdx,
    valid: validCount,
    invalid: invalidCount,
    duplicates: duplicateCount,
    contacts,
  }
}
