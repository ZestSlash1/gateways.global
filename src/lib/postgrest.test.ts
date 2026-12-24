import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allRows, chunks, inChunks, rowsIn } from './postgrest'

function fixture(total: number, cap = 1000, fault?: 'error' | 'missing' | 'drift' | 'empty') {
  const calls: { offset: number; limit: number; order: string | null; count: string | null }[] = []
  const db = createClient('https://database.test', 'fixture', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const params = new URL(String(input)).searchParams
        const offset = Number(params.get('offset'))
        const limit = Number(params.get('limit'))
        calls.push({ offset, limit, order: params.get('order'), count: new Headers(init?.headers).get('Prefer') })
        if (offset && fault === 'error') return Response.json({ message: 'Page failed' }, { status: 400 })
        const length = offset && fault === 'empty' ? 0 : Math.min(cap, limit, total - offset)
        const count = fault === 'drift' && offset ? total + 1 : total
        const range = length ? offset + '-' + (offset + length - 1) : '*'
        const headers = new Headers()
        if (fault !== 'missing') headers.set('Content-Range', range + '/' + count)
        return Response.json(Array.from({ length }, (_, i) => ({ id: i + offset })), { headers })
      },
    },
  })
  return { db, calls }
}

test('reads the full 20,901-row list through the installed Supabase client in stable order', async () => {
  const { db, calls } = fixture(20901)
  const { data, error } = await allRows(db.from('leads').select('id').order('created_at', { ascending: false }))
  assert.equal(error, null)
  assert.equal(data.length, 20901)
  assert.equal(new Set(data.map(row => row.id)).size, data.length)
  assert.equal(calls.length, 21)
  assert.ok(calls.every(call => call.limit <= 1000 && call.count === 'count=exact' && call.order === 'created_at.desc,id.asc'))
})

test('count handles exact multiples, empty sets, lower server caps and bounded windows', async () => {
  for (const total of [0, 1, 999, 1000, 1001, 2000]) {
    const { db, calls } = fixture(total)
    const { data } = await allRows(db.from('leads').select('id'))
    assert.equal(data?.length, total)
    assert.equal(calls.length, Math.max(1, Math.ceil(total / 1000)))
  }
  const { db, calls } = fixture(3000, 450)
  const { data } = await allRows(db.from('audit_log').select('id'), 'id', 1234)
  assert.equal(data?.length, 1234)
  assert.deepEqual(calls.map(call => call.offset), [0, 450, 900])
})

test('failed or incomplete pages never return a partial list', async () => {
  for (const fault of ['drift', 'empty', 'missing'] as const) {
    const { db } = fixture(2000, 1000, fault)
    await assert.rejects(allRows(db.from('leads').select('id')))
  }
  const { db } = fixture(2000, 1000, 'error')
  const result = await allRows(db.from('leads').select('id'))
  assert.equal(result.data, null)
  assert.equal(result.error?.message, 'Page failed')
})

test('one IN value matching many domains pages through all suppressions', async () => {
  const { db } = fixture(2001)
  const result = await rowsIn(['a@example.test', 'a@example.test'], batch =>
    db.from('suppression_list').select('id').in('email', batch))
  assert.equal(result.data?.length, 2001)
})

test('URL budgets respect encoded bytes, repeated keys, and the RPC cap', () => {
  const emails = Array.from({ length: 1234 }, (_, i) => 'créole+' + i + '@example.test')
  const groups = Array.from(inChunks([...emails, ...emails]))
  assert.deepEqual(groups.flat(), emails)
  assert.ok(groups.every(group => new URLSearchParams({ email: 'in.(' + group.join(',') + ')' }).toString().length < 5100))
  assert.throws(() => Array.from(inChunks(['x'.repeat(5100)])), RangeError)
  assert.deepEqual(Array.from(chunks(emails)).map(batch => batch.length), [1000, 234])
  assert.throws(() => Array.from(chunks(emails, 5000)), RangeError)
})
