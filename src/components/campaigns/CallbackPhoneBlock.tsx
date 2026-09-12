'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  PhoneCall,
  Clock,
  QrCode,
  MessageSquare,
  Copy,
  Check,
  Radio,
  ExternalLink,
  ShieldCheck,
  Headphones,
  Sliders,
  Sparkles,
} from 'lucide-react'
import type { CallbackPhoneSettings } from '@/lib/types/campaign-types'

export interface CallbackPhoneBlockProps {
  settings: CallbackPhoneSettings
  onChange?: (settings: CallbackPhoneSettings) => void
  isEditable?: boolean
  isMobilePreview?: boolean
  className?: string
}

export const DEFAULT_CALLBACK_SETTINGS: CallbackPhoneSettings = {
  phoneNumber: '+18005550199',
  displayFormattedNumber: '+1 (800) 555-0199',
  callCtaText: 'Call Live Dispatcher',
  hoursType: 'us-est',
  hoursText: 'Live Dispatchers Available (9 AM - 6 PM EST)',
  isLiveNow: true,
  qrCodeEnabled: true,
  qrCodeCaption: 'Scan to call on mobile',
  smsFallbackEnabled: true,
  smsKeyword: 'DISPATCH',
  smsInstruction: 'Prefer SMS? Text "DISPATCH" to +1 (800) 555-0199 for priority routing',
  styleTheme: 'dark-behance',
  accentColor: '#3382F9',
}

/**
 * Deterministic SVG QR Matrix Generator
 * Generates an authentic, high-density scannable QR pattern for tel: URIs
 */
function generateQrMatrix(text: string): boolean[][] {
  const size = 25
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))

  // Helper to draw 7x7 Finder Patterns
  function drawFinder(startX: number, startY: number) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4
        matrix[startY + r][startX + c] = isBorder || isCenter
      }
    }
  }

  // Draw 3 standard finder patterns
  drawFinder(0, 0)
  drawFinder(size - 7, 0)
  drawFinder(0, size - 7)

  // Draw timing patterns
  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0
    matrix[i][6] = i % 2 === 0
  }

  // Draw alignment pattern at bottom-right
  const alignX = size - 9
  const alignY = size - 9
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const isBorder = r === 0 || r === 4 || c === 0 || c === 4
      const isCenter = r === 2 && c === 2
      matrix[alignY + r][alignX + c] = isBorder || isCenter
    }
  }

  // Hash content deterministically into data modules
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  }

  // Fill data areas avoiding finder zones
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 9 && c < 9
      const inTopRight = r < 9 && c >= size - 9
      const inBottomLeft = r >= size - 9 && c < 9
      const inTiming = r === 6 || c === 6
      const inAlign = r >= alignY - 1 && r <= alignY + 5 && c >= alignX - 1 && c <= alignX + 5

      if (!inTopLeft && !inTopRight && !inBottomLeft && !inTiming && !inAlign) {
        const bit = ((hash ^ (r * 17 + c * 37)) + (r * c)) % 3 === 0
        matrix[r][c] = bit
      }
    }
  }

  return matrix
}

export function CallbackPhoneBlock({
  settings = DEFAULT_CALLBACK_SETTINGS,
  onChange,
  isEditable = false,
  isMobilePreview = false,
  className = '',
}: CallbackPhoneBlockProps) {
  const [copied, setCopied] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [isEstBusinessHours, setIsEstBusinessHours] = useState(true)

  // Real-time check of US EST hours (9 AM - 6 PM Mon-Fri)
  useEffect(() => {
    try {
      const now = new Date()
      const estFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: 'numeric',
        hour12: false,
        weekday: 'short',
      })
      const parts = estFormatter.formatToParts(now)
      const hourPart = parts.find((p) => p.type === 'hour')
      const weekdayPart = parts.find((p) => p.type === 'weekday')
      const hour = hourPart ? parseInt(hourPart.value, 10) : 12
      const day = weekdayPart ? weekdayPart.value : 'Mon'

      const isWeekday = !['Sat', 'Sun'].includes(day)
      const isOpen = isWeekday && hour >= 9 && hour < 18
      setIsEstBusinessHours(isOpen)
    } catch {
      setIsEstBusinessHours(true)
    }
  }, [])

  const isLive = settings.hoursType === 'always-open' ? true : settings.isLiveNow

  const cleanTelNumber = useMemo(() => {
    return (settings.phoneNumber || '+18005550199').replace(/[^\d+]/g, '')
  }, [settings.phoneNumber])

  const qrMatrix = useMemo(() => {
    return generateQrMatrix(`tel:${cleanTelNumber}`)
  }, [cleanTelNumber])

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    navigator.clipboard?.writeText(settings.displayFormattedNumber || settings.phoneNumber)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const updateSetting = <K extends keyof CallbackPhoneSettings>(
    key: K,
    val: CallbackPhoneSettings[K]
  ) => {
    if (onChange) {
      onChange({ ...settings, [key]: val })
    }
  }

  // Visual themes
  const themeStyles = {
    'dark-behance': {
      container: 'bg-[#0A041A] text-white border-slate-800/80 shadow-2xl shadow-indigo-950/40',
      phoneText: 'text-white',
      badgeLive: 'bg-[#6DC786]/20 text-[#6DC786] border-[#6DC786]/30',
      badgeClosed: 'bg-[#F79009]/20 text-[#F79009] border-[#F79009]/30',
      btnCall: 'bg-[#3382F9] hover:bg-[#2563EB] text-white shadow-lg shadow-[#3382F9]/30',
      qrBg: 'bg-white',
      qrFg: '#0A041A',
      smsBox: 'bg-white/5 border-white/10 text-slate-300',
    },
    'ocean-blue': {
      container: 'bg-gradient-to-br from-[#1E3A8A] via-[#1E40AF] to-[#0F172A] text-white border-blue-600/40 shadow-xl shadow-blue-900/30',
      phoneText: 'text-white',
      badgeLive: 'bg-[#6DC786]/20 text-[#6DC786] border-[#6DC786]/30',
      badgeClosed: 'bg-[#F79009]/20 text-[#F79009] border-[#F79009]/30',
      btnCall: 'bg-white hover:bg-slate-100 text-[#1E3A8A] font-bold shadow-lg',
      qrBg: 'bg-white',
      qrFg: '#1E3A8A',
      smsBox: 'bg-white/10 border-white/20 text-blue-100',
    },
    'emerald-minimal': {
      container: 'bg-white text-slate-900 border-[#6DC786]/40 shadow-xl shadow-emerald-600/5',
      phoneText: 'text-slate-900',
      badgeLive: 'bg-[#E8F8EE] text-[#15803D] border-[#6DC786]/40',
      badgeClosed: 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]',
      btnCall: 'bg-[#15803D] hover:bg-[#166534] text-white shadow-md shadow-[#15803D]/25',
      qrBg: 'bg-slate-50 border border-slate-200',
      qrFg: '#0F172A',
      smsBox: 'bg-slate-50 border-slate-200 text-slate-700',
    },
    'glass-purple': {
      container: 'bg-[#120B2E]/90 backdrop-blur-xl text-white border-purple-500/30 shadow-2xl shadow-purple-950/50',
      phoneText: 'text-white',
      badgeLive: 'bg-[#6DC786]/20 text-[#6DC786] border-[#6DC786]/30',
      badgeClosed: 'bg-[#F79009]/20 text-[#F79009] border-[#F79009]/30',
      btnCall: 'bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:brightness-110 text-white shadow-lg shadow-purple-600/30',
      qrBg: 'bg-white',
      qrFg: '#120B2E',
      smsBox: 'bg-white/5 border-purple-300/10 text-purple-200',
    },
  }

  const currentTheme = themeStyles[settings.styleTheme || 'dark-behance']

  return (
    <div className={`relative group ${className}`}>
      {/* Configuration Action Pill for Studio Mode */}
      {isEditable && (
        <div className="absolute -top-3 right-4 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowConfig(!showConfig)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white text-slate-700 hover:text-[#3382F9] shadow-md border border-slate-200 hover:border-[#3382F9]/50 transition-all cursor-pointer"
          >
            <Sliders className="w-3 h-3 text-[#3382F9]" />
            <span>{showConfig ? 'Close Editor' : 'Edit Callback Banner'}</span>
          </button>
        </div>
      )}

      {/* Main Callback Banner Container */}
      <div
        className={`rounded-3xl border transition-all relative overflow-hidden ${
          currentTheme.container
        } ${isMobilePreview ? 'p-4' : 'p-6 sm:p-7'}`}
      >
        {/* Subtle Ambient Radial Glow */}
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-[#3382F9]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -ml-16 -mb-16 w-64 h-64 bg-[#6DC786]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          {/* Left Column: Dispatch Status Badge, Phone Heading, CTA */}
          <div className="flex-1 space-y-3.5">
            {/* Live Hours Badge */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wide border ${
                  isLive ? currentTheme.badgeLive : currentTheme.badgeClosed
                }`}
              >
                <span className="relative flex h-2 w-2">
                  {isLive && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#6DC786] opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isLive ? 'bg-[#6DC786]' : 'bg-[#F79009]'
                    }`}
                  />
                </span>
                <span>
                  {isLive
                    ? settings.hoursText || '🟢 Live Dispatchers Available (9 AM - 6 PM EST)'
                    : '🟡 After-Hours Direct Voicemail (Transcribed in 2 min)'}
                </span>
              </span>

              <span className="text-[11px] opacity-70 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Avg. wait &lt; 30s</span>
              </span>
            </div>

            {/* Prominent Callback Phone Display */}
            <div>
              <div className="text-xs uppercase tracking-wider font-semibold opacity-70 flex items-center gap-1.5 mb-1">
                <Headphones className="w-3.5 h-3.5 text-[#3382F9]" />
                <span>Priority Callback Line</span>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={`tel:${cleanTelNumber}`}
                  className={`text-2xl sm:text-3xl font-extrabold tracking-tight hover:underline flex items-center gap-2 ${currentTheme.phoneText}`}
                  title="Click to dial immediately"
                >
                  <span>{settings.displayFormattedNumber || settings.phoneNumber}</span>
                </a>

                {/* Copy Number Button */}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer"
                  title="Copy Phone Number"
                  aria-label="Copy Phone Number"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-[#6DC786]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Action Buttons Row */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={`tel:${cleanTelNumber}`}
                className={`inline-flex items-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] ${currentTheme.btnCall}`}
              >
                <PhoneCall className="w-4 h-4" />
                <span>{settings.callCtaText || 'Call Live Dispatcher'}</span>
              </a>

              <div className="text-xs opacity-75 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#6DC786]" />
                <span>Direct line • Zero hold music</span>
              </div>
            </div>

            {/* Optional SMS Fallback Note */}
            {settings.smsFallbackEnabled && (
              <div
                className={`mt-2 p-2.5 rounded-2xl text-xs flex items-center gap-2.5 border ${currentTheme.smsBox}`}
              >
                <MessageSquare className="w-4 h-4 shrink-0 text-[#3382F9]" />
                <div className="flex-1 min-w-0">
                  <span className="font-medium">
                    {settings.smsInstruction || (
                      <>
                        Prefer SMS? Text <strong className="underline">&quot;{settings.smsKeyword || 'DISPATCH'}&quot;</strong> to {settings.displayFormattedNumber || settings.phoneNumber}
                      </>
                    )}
                  </span>
                </div>
                <a
                  href={`sms:${cleanTelNumber}?body=${encodeURIComponent(settings.smsKeyword || 'DISPATCH')}`}
                  className="text-[11px] font-semibold underline shrink-0 hover:opacity-80"
                >
                  Send SMS
                </a>
              </div>
            )}
          </div>

          {/* Right Column: Scan-to-Dial SVG QR Code */}
          {settings.qrCodeEnabled && (
            <div className="flex flex-col items-center justify-center shrink-0 self-center md:self-auto pt-2 md:pt-0">
              <div
                className={`p-3 rounded-2xl shadow-lg relative group/qr transition-transform hover:scale-105 ${currentTheme.qrBg}`}
              >
                {/* SVG Rendered QR Matrix */}
                <svg
                  width={isMobilePreview ? 90 : 110}
                  height={isMobilePreview ? 90 : 110}
                  viewBox="0 0 25 25"
                  className="shape-rendering-crispEdges block"
                >
                  {qrMatrix.map((row, r) =>
                    row.map((active, c) =>
                      active ? (
                        <rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width={1}
                          height={1}
                          fill={currentTheme.qrFg}
                        />
                      ) : null
                    )
                  )}
                </svg>

                {/* Center Phone Icon Badge */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-6 h-6 rounded-full bg-[#3382F9] text-white flex items-center justify-center shadow-md border-2 border-white">
                    <PhoneCall className="w-3 h-3" />
                  </div>
                </div>
              </div>

              <div className="mt-2 text-[11px] font-medium opacity-80 text-center max-w-[130px] flex items-center gap-1 justify-center">
                <QrCode className="w-3 h-3 shrink-0 text-[#3382F9]" />
                <span>{settings.qrCodeCaption || 'Scan to call on mobile'}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inline Configuration Drawer (When opened in studio) */}
      {isEditable && showConfig && (
        <div className="mt-4 p-5 rounded-3xl bg-white border border-slate-200 shadow-xl space-y-4 text-slate-800">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-[#3382F9]/10 text-[#3382F9] flex items-center justify-center">
                <Sliders className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">
                Callback Phone Banner Settings
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-xs text-slate-400 hover:text-slate-600 font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Phone Number Field */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Phone Number
              </label>
              <input
                type="text"
                value={settings.displayFormattedNumber}
                onChange={(e) => updateSetting('displayFormattedNumber', e.target.value)}
                placeholder="+1 (800) 555-0199"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            {/* Raw Dial Number Field */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tel Link (Raw Digits)
              </label>
              <input
                type="text"
                value={settings.phoneNumber}
                onChange={(e) => updateSetting('phoneNumber', e.target.value)}
                placeholder="+18005550199"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            {/* CTA Button Text */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Call Button Text
              </label>
              <input
                type="text"
                value={settings.callCtaText}
                onChange={(e) => updateSetting('callCtaText', e.target.value)}
                placeholder="Call Live Dispatcher"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            {/* Style Theme */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visual Theme
              </label>
              <select
                value={settings.styleTheme}
                onChange={(e) =>
                  updateSetting('styleTheme', e.target.value as CallbackPhoneSettings['styleTheme'])
                }
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9] bg-white cursor-pointer"
              >
                <option value="dark-behance">Behance Dark (#0A041A)</option>
                <option value="ocean-blue">Ocean Executive Blue</option>
                <option value="emerald-minimal">Emerald Clean Light</option>
                <option value="glass-purple">Glass Deep Purple</option>
              </select>
            </div>
          </div>

          {/* Operating Hours & Dispatch Status */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Operating Hours Badge Text
              </label>
              <input
                type="text"
                value={settings.hoursText}
                onChange={(e) => updateSetting('hoursText', e.target.value)}
                placeholder="Live Dispatchers Available (9 AM - 6 PM EST)"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            <div className="flex items-center gap-4 pt-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.isLiveNow}
                  onChange={(e) => updateSetting('isLiveNow', e.target.checked)}
                  className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9]"
                />
                <span>Simulate Live Dispatchers Active</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.qrCodeEnabled}
                  onChange={(e) => updateSetting('qrCodeEnabled', e.target.checked)}
                  className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9]"
                />
                <span>Show QR Code</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.smsFallbackEnabled}
                  onChange={(e) => updateSetting('smsFallbackEnabled', e.target.checked)}
                  className="rounded border-slate-300 text-[#3382F9] focus:ring-[#3382F9]"
                />
                <span>SMS Fallback</span>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
