'use client'

import React, { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { THEME_STORAGE_KEY } from '@/lib/theme'

// The theme is the `dark` class on <html> (set before hydration by the
// layout's inline script); React reads it from there instead of copying it.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}
const isDarkNow = () => document.documentElement.classList.contains('dark')
// The server can't know the viewer's theme: render no icon until hydrated.
const isDarkOnServer = () => null

/** Light/dark switch; dark unless the viewer chose light. */
export function ThemeToggle() {
  const isDark = useSyncExternalStore<boolean | null>(subscribe, isDarkNow, isDarkOnServer)

  const toggle = () => {
    const next = !isDarkNow()
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light')
    } catch {
      // storage unavailable: the choice lasts until reload
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="w-8 h-8 rounded-full flex items-center justify-center border border-slate-200/80 bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
    >
      {isDark === null ? null : isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
    </button>
  )
}
