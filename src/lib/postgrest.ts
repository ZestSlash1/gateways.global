import type { PostgrestError } from '@supabase/supabase-js'

export const PAGE_SIZE = 1000

/** For POST bodies with at most one returned row per input key. */
export function* chunks<T>(values: readonly T[], size = PAGE_SIZE): Generator<T[]> {
  if (!Number.isInteger(size) || size < 1 || size > PAGE_SIZE) throw new RangeError('Invalid PostgREST chunk size')
  for (let from = 0; from < values.length; from += size) yield values.slice(from, from + size)
}

/** URL filters have a separate budget from the number of returned rows. */
export function* inChunks(values: readonly string[]): Generator<string[]> {
  let batch: string[] = []
  let used = 0
  for (const value of new Set(values)) {
    // URLSearchParams accounts for UTF-8, escapes and PostgREST list punctuation.
    const length = new URLSearchParams({ q: '"' + value + '",' }).toString().length
    if (length > 5000) throw new RangeError('Individual filter value is too long')
    if (used + length > 5000 || batch.length === PAGE_SIZE) {
      yield batch
      batch = []
      used = 0
    }
    used += length
    batch.push(value)
  }
  if (batch.length) yield batch
}

type PageQuery<T> = {
  order(column: string): unknown
  setHeader(name: string, value: string): unknown
  range(start: number, end: number): PromiseLike<{ data: T[] | null; error: PostgrestError | null; count: number | null }>
}

type Results<T> = { data: T[]; error: null } | { data: null; error: PostgrestError }

/**
 * Consume one new Supabase SELECT builder. Set business ordering before calling.
 * The final order column must uniquely identify each row. Count detects shorter
 * server pages, missing pages and dataset size changes during a read. This is
 * not a transactional snapshot, so mutations must recheck their predicates.
 */
export async function allRows<T>(query: PageQuery<T>, key = 'id', limit = Infinity): Promise<Results<T>> {
  if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Invalid row limit')
  query.order(key)
  query.setHeader('Prefer', 'count=exact')
  const rows: T[] = []
  let total: number | null = null
  while (rows.length < limit) {
    const end = Math.min(rows.length + PAGE_SIZE, limit) - 1
    const { data, error, count } = await query.range(rows.length, end)
    if (error) return { data: null, error }
    if (!data || count === null) throw new Error('Incomplete database response. Missing rows or exact count.')
    if (total !== null && count !== total) throw new Error('Row count changed during pagination. Refresh to retry.')
    total = count
    if (rows.length + data.length > Math.min(total, end + 1)) throw new Error('Unexpected database page size')
    rows.push(...data)
    if (rows.length >= total) break
    if (!data.length) throw new Error('Empty database page before the final row')
  }
  return { data: rows, error: null }
}

/** Each input chunk may match many rows, e.g. one address on multiple domains. */
export async function rowsIn<T>(
  values: readonly string[],
  read: (batch: string[]) => PageQuery<T>,
  key = 'id'
): Promise<Results<T>> {
  const rows: T[] = []
  for (const batch of inChunks(values)) {
    const result = await allRows(read(batch), key)
    if (result.error) return result
    for (const row of result.data) rows.push(row)
  }
  return { data: rows, error: null }
}
