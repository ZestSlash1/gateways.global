'use client'

import React, { useEffect } from 'react'

let openModalsCount = 0
let originalOverflow = ''
let originalOverscroll = ''
let originalPaddingRight = ''

/**
 * Locks document body scroll cleanly and counter-safely,
 * compensating for scrollbar width to prevent layout shifts.
 */
export function lockBodyScroll() {
  if (typeof document === 'undefined') return

  if (openModalsCount === 0) {
    originalOverflow = document.body.style.overflow
    originalOverscroll = document.body.style.overscrollBehavior
    originalPaddingRight = document.body.style.paddingRight

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth

    document.body.style.overflow = 'hidden'
    document.body.style.overscrollBehavior = 'none'
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`
    }
  }
  openModalsCount++
}

/**
 * Unlocks document body scroll when all open modals are closed.
 */
export function unlockBodyScroll() {
  if (typeof document === 'undefined') return

  openModalsCount = Math.max(0, openModalsCount - 1)
  if (openModalsCount === 0) {
    document.body.style.overflow = originalOverflow
    document.body.style.overscrollBehavior = originalOverscroll
    document.body.style.paddingRight = originalPaddingRight
  }
}

/**
 * React hook to lock body scroll while a modal is mounted/open.
 */
export function useBodyScrollLock(isOpen: boolean = true) {
  useEffect(() => {
    if (!isOpen) return
    lockBodyScroll()
    return () => {
      unlockBodyScroll()
    }
  }, [isOpen])
}

const FOCUSABLE_SELECTORS = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/**
 * Gets the current count of open modals locking body scroll (useful for tests).
 */
export function getOpenModalsCount() {
  return openModalsCount
}

/**
 * Resets modal count and styles (useful for test teardown).
 */
export function resetBodyScrollLock() {
  openModalsCount = 0
  if (typeof document !== 'undefined') {
    document.body.style.overflow = originalOverflow || ''
    document.body.style.overscrollBehavior = originalOverscroll || ''
    document.body.style.paddingRight = originalPaddingRight || ''
  }
  originalOverflow = ''
  originalOverscroll = ''
  originalPaddingRight = ''
}

export type ModalA11yOptions<T extends HTMLElement = HTMLElement> = {
  isOpen: boolean
  containerRef?: React.RefObject<T | null>
  onDismiss?: () => void
  initialFocusRef?: React.RefObject<HTMLElement | null>
}

/**
 * React hook for accessible focus management:
 * - Traps focus inside the modal on Tab / Shift+Tab
 * - Listens for Escape key to trigger onDismiss
 * - Focuses first focusable element when opened
 * - Restores focus to the previously active element on close
 * - Automatically locks and unlocks document body scroll
 *
 * Supports both:
 * 1. `const modalRef = useModalA11y<HTMLDivElement>(isOpen, onDismiss)`
 * 2. `useModalA11y({ isOpen, containerRef, onDismiss })`
 */
export function useModalA11y<T extends HTMLElement = HTMLElement>(
  isOpenOrOptions: boolean | ModalA11yOptions<T>,
  maybeOnDismiss?: () => void,
  maybeInitialFocusRef?: React.RefObject<HTMLElement | null>
): React.RefObject<T | null> {
  const internalRef = React.useRef<T>(null)

  const isObject = typeof isOpenOrOptions === 'object' && isOpenOrOptions !== null
  const isOpen = isObject ? isOpenOrOptions.isOpen : Boolean(isOpenOrOptions)
  const containerRef = (
    isObject && isOpenOrOptions.containerRef ? isOpenOrOptions.containerRef : internalRef
  ) as React.RefObject<HTMLElement | null>
  const onDismiss = isObject ? isOpenOrOptions.onDismiss : maybeOnDismiss
  const initialFocusRef = isObject ? isOpenOrOptions.initialFocusRef : maybeInitialFocusRef

  // Lock body scroll while open
  useBodyScrollLock(isOpen)

  useEffect(() => {
    if (!isOpen) return

    const previousActiveElement =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null

    // Initial focus
    const timer = setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus()
      } else if (containerRef.current) {
        const focusable = containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
        if (focusable.length > 0) {
          focusable[0].focus()
        } else {
          containerRef.current.focus()
        }
      }
    }, 50)

    // Keyboard handlers: Escape to close, Tab focus trapping
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onDismiss?.()
        return
      }

      if (e.key === 'Tab' && containerRef.current) {
        const focusable = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
        ).filter((el) => el.offsetParent !== null) // visible only

        if (focusable.length === 0) {
          e.preventDefault()
          return
        }

        const firstElement = focusable[0]
        const lastElement = focusable[focusable.length - 1]

        if (e.shiftKey) {
          if (
            document.activeElement === firstElement ||
            !containerRef.current.contains(document.activeElement)
          ) {
            e.preventDefault()
            lastElement.focus()
          }
        } else {
          if (
            document.activeElement === lastElement ||
            !containerRef.current.contains(document.activeElement)
          ) {
            e.preventDefault()
            firstElement.focus()
          }
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', handleKeyDown, true)
      if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
        previousActiveElement.focus()
      }
    }
  }, [isOpen, containerRef, onDismiss, initialFocusRef])

  return (
    isObject && isOpenOrOptions.containerRef ? isOpenOrOptions.containerRef : internalRef
  ) as React.RefObject<T | null>
}
