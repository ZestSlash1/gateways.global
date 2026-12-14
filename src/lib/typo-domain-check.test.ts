import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTypoDomain, damerauLevenshteinDistance } from './typo-domain-check'

test('an exact match to a well-known domain is not flagged as a typo', () => {
  const result = checkTypoDomain('gmail.com')
  assert.equal(result.isTypo, false)
})

test('a distance-1 typo (adjacent transposition) is flagged', () => {
  const result = checkTypoDomain('gmial.com')
  assert.equal(result.isTypo, true)
  assert.equal(result.typoOf, 'gmail.com')
})

test('a distance-2 typo is flagged', () => {
  const result = checkTypoDomain('yah00.com')
  assert.equal(result.isTypo, true)
  assert.equal(result.typoOf, 'yahoo.com')
})

test('a domain 3+ edits away from every reference is not flagged', () => {
  const result = checkTypoDomain('totallydifferentdomain.io')
  assert.equal(result.isTypo, false)
})

test('a real unrelated small-business domain is not flagged', () => {
  // "acme-industries.com" is nowhere near any reference domain by edit
  // distance - this is the false-positive case the fixed reference list
  // (over a dynamic popularity dataset) is meant to avoid.
  const result = checkTypoDomain('acme-industries.com')
  assert.equal(result.isTypo, false)
})

test('damerauLevenshteinDistance counts an adjacent transposition as 1 edit', () => {
  assert.equal(damerauLevenshteinDistance('gmial', 'gmail'), 1)
})

test('damerauLevenshteinDistance of identical strings is 0', () => {
  assert.equal(damerauLevenshteinDistance('gmail.com', 'gmail.com'), 0)
})
