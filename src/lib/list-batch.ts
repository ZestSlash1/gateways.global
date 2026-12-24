import { runBulkEmailValidation, summarizeValidation, type BulkValidationOptions, type BulkValidationProgress,
  type RawValidationRow, type ValidatedEmailRecord, type BulkValidationSummary } from './email-validator'

export type ReviewList = { label: string; rows: RawValidationRow[] }
export type BatchResult = { files: BulkValidationSummary[]; combined: BulkValidationSummary }
const key = (row: RawValidationRow) => row.email.trim().toLowerCase()

export async function reviewLists(lists: ReviewList[], options: BulkValidationOptions,
  progress?: (index: number, update: BulkValidationProgress) => void): Promise<BatchResult> {
  if (!lists.length || lists.some(l => !l.rows.length || l.rows.length > 100000)) throw new Error('Use 1 to 100,000 rows per list.')
  if (lists.reduce((n, l) => n + l.rows.length, 0) > 300000) throw new Error('Split this batch into groups of up to 300,000 rows.')
  if (!['hygiene', 'smtp-checker'].includes(options.provider ?? 'hygiene')) throw new Error('Select a free review mode.')
  const start = Date.now()
  // Assign each distinct address to its first file, before scheduling network work.
  const owner = new Map<string, number>()
  const work = lists.map((list, i) => list.rows.filter(row => {
    const address = key(row)
    if (owner.has(address)) return false
    owner.set(address, i)
    return true
  }))
  const checked = new Map<string, ValidatedEmailRecord>()
  const reports: BulkValidationSummary[] = []
  let cursor = 0
  async function worker() {
    while (cursor < lists.length) {
      options.signal?.throwIfAborted()
      const index = cursor++
      if (!work[index].length) continue
      const report = await runBulkEmailValidation(work[index], {
        ...options, provider: options.provider ?? 'hygiene', domainConcurrency: 1, label: lists[index].label,
        onProgress: p => progress?.(index, p),
      })
      reports[index] = report
      for (const row of report.records) checked.set(row.email, row)
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, lists.length) }, worker))
  options.signal?.throwIfAborted()

  function assemble(indexes: number[]) {
    const records: ValidatedEmailRecord[] = []
    const seen = new Set<string>(), domains = new Set<string>(), sources = new Set<number>()
    let count = 0
    for (const i of indexes) {
      for (const row of lists[i].rows) {
        const email = key(row)
        const result = checked.get(email)
        if (!result) throw new Error('Missing list result. Refresh the batch.')
        sources.add(owner.get(email)!)
        // Never propagate another client's name or company with a shared verdict.
        const { firstName, lastName, company, phone } = row
        const rec = { ...result, firstName, lastName, company, phone, id: 'row-' + records.length }
        if (seen.has(email)) {
          rec.status = 'duplicate'
          rec.mailboxVerified = false
          rec.reason = 'Duplicate address in selection'
          rec.score = 0
        } else {
          seen.add(email)
          if (rec.mailboxVerified !== undefined) count++
          if (rec.route || rec.mailHost) domains.add(rec.domain)
        }
        records.push(rec)
      }
    }
    const relevant = [...sources].map(i => reports[i])
    const warnings = [...new Set(relevant.flatMap(report => report.warnings))]
    return summarizeValidation(records, { configured: relevant.some(r => r.mailboxVerification.configured),
      provider: options.provider ?? 'hygiene', checked: count }, warnings, domains.size, Date.now() - start)
  }
  return { files: lists.map((_, i) => assemble([i])), combined: assemble(lists.map((_, i) => i)) }
}
