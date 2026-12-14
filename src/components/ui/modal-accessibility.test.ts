import test from 'node:test'
import assert from 'node:assert/strict'
import {
  lockBodyScroll,
  unlockBodyScroll,
  getOpenModalsCount,
  resetBodyScrollLock,
} from './modal-trap'

test('modal-trap: lockBodyScroll and unlockBodyScroll manage counter and styles', () => {
  // Mock DOM environment if not present
  const originalDoc = globalThis.document
  const originalWin = globalThis.window

  const fakeBodyStyle: Record<string, string> = {
    overflow: 'auto',
    overscrollBehavior: 'auto',
    paddingRight: '',
  }

  const fakeDoc = {
    body: {
      style: fakeBodyStyle,
    },
    documentElement: {
      clientWidth: 1024,
    },
  } as unknown as Document

  const fakeWin = {
    innerWidth: 1040,
  } as unknown as Window & typeof globalThis

  try {
    (globalThis as any).document = fakeDoc;
    (globalThis as any).window = fakeWin

    resetBodyScrollLock()
    fakeBodyStyle.overflow = 'auto'
    fakeBodyStyle.overscrollBehavior = 'auto'
    fakeBodyStyle.paddingRight = ''

    assert.equal(getOpenModalsCount(), 0)
    assert.equal(fakeBodyStyle.overflow, 'auto')

    // First modal opens
    lockBodyScroll()
    assert.equal(getOpenModalsCount(), 1)
    assert.equal(fakeBodyStyle.overflow, 'hidden')
    assert.equal(fakeBodyStyle.overscrollBehavior, 'none')
    // Scrollbar width compensation (1040 - 1024 = 16px)
    assert.equal(fakeBodyStyle.paddingRight, '16px')

    // Second nested modal opens (e.g. confirmation dialog inside studio)
    lockBodyScroll()
    assert.equal(getOpenModalsCount(), 2)
    assert.equal(fakeBodyStyle.overflow, 'hidden')

    // First modal closes: body should still remain locked
    unlockBodyScroll()
    assert.equal(getOpenModalsCount(), 1)
    assert.equal(fakeBodyStyle.overflow, 'hidden')

    // Second modal closes: body scroll should be restored
    unlockBodyScroll()
    assert.equal(getOpenModalsCount(), 0)
    assert.equal(fakeBodyStyle.overflow, 'auto')
    assert.equal(fakeBodyStyle.overscrollBehavior, 'auto')
    assert.equal(fakeBodyStyle.paddingRight, '')
  } finally {
    resetBodyScrollLock();
    (globalThis as any).document = originalDoc;
    (globalThis as any).window = originalWin
  }
})

test('modal-trap: unlockBodyScroll does not decrement below zero', () => {
  resetBodyScrollLock()
  assert.equal(getOpenModalsCount(), 0)

  unlockBodyScroll()
  assert.equal(getOpenModalsCount(), 0)

  unlockBodyScroll()
  assert.equal(getOpenModalsCount(), 0)
})

test('modal-trap: handles SSR gracefully without document', () => {
  const originalDoc = globalThis.document
  try {
    (globalThis as any).document = undefined

    // Should execute safely without throwing ReferenceError
    assert.doesNotThrow(() => {
      lockBodyScroll()
      unlockBodyScroll()
      resetBodyScrollLock()
    })
  } finally {
    (globalThis as any).document = originalDoc
  }
})
