import test from 'node:test'
import assert from 'node:assert/strict'
import { queueView } from './queue-view'

test('all live checks stay visible while old failures remain in history', () => {
  const items = ['submitting', 'running', 'paused', 'failed', 'cancelled', 'completed'].map(status => ({ status }))
  assert.deepEqual(queueView(items).current, items.slice(0, 3))
  assert.deepEqual(queueView(items).history, items.slice(3))
})

test('show the latest outcome when idle, including a failed submission', () => {
  const items = [{ status: 'failed' }, { status: 'completed' }]
  assert.deepEqual(queueView(items), { current: items.slice(0, 1), history: items.slice(1) })
  assert.deepEqual(queueView([]), { current: [], history: [] })
})
