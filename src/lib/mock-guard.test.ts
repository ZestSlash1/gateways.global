import test from 'node:test'
import assert from 'node:assert/strict'
import { stripMockOptions } from './mock-guard'

function withEnv<T>(env: string, fn: () => T): T {
  const prev = process.env.NODE_ENV
  ;(process.env as Record<string, string>).NODE_ENV = env
  try {
    return fn()
  } finally {
    ;(process.env as Record<string, string>).NODE_ENV = prev as string
  }
}

const input = { domain: 'gateways.global', mock: 'pass', mockDkimPass: true, mockCampaigns: [{ id: 1 }] }

test('production drops every mock* option and keeps real ones', () => {
  const out = withEnv('production', () => stripMockOptions(input))
  assert.deepEqual(out, { domain: 'gateways.global' })
})

test('non-production leaves mock options intact for tests', () => {
  assert.deepEqual(withEnv('test', () => stripMockOptions(input)), input)
})

test('production does not mutate the caller\'s object', () => {
  withEnv('production', () => stripMockOptions(input))
  assert.equal(input.mock, 'pass')
})
