'use client'

import React, { useState, useMemo } from 'react'
import {
  PhoneCall,
  Clock,
  Copy,
  Check,
  Headphones,
  Sliders,
  AlertCircle,
} from 'lucide-react'
import type { CallbackPhoneSettings } from '@/lib/types/campaign-types'
import { isRealCallbackNumber } from '@/lib/compose-email'

export interface CallbackPhoneBlockProps {
  settings: CallbackPhoneSettings
  onChange?: (settings: CallbackPhoneSettings) => void
  isEditable?: boolean
  isMobilePreview?: boolean
  className?: string
}

export const DEFAULT_CALLBACK_SETTINGS: CallbackPhoneSettings = {
  phoneNumber: '',
  displayFormattedNumber: '',
  callCtaText: 'Call us',
  hoursType: 'us-est',
  hoursText: '',
  isLiveNow: false,
  qrCodeEnabled: false,
  qrCodeCaption: '',
  smsFallbackEnabled: false,
  smsKeyword: '',
  smsInstruction: '',
  styleTheme: 'dark-behance',
  accentColor: '#3382F9',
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

  const isReal = isRealCallbackNumber(settings?.phoneNumber || '')

  const cleanTelNumber = useMemo(() => {
    return (settings?.phoneNumber || '').replace(/[^\d+]/g, '')
  }, [settings?.phoneNumber])

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const textToCopy = settings?.displayFormattedNumber || settings?.phoneNumber
    if (textToCopy) {
      navigator.clipboard?.writeText(textToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const updateSetting = <K extends keyof CallbackPhoneSettings>(
    key: K,
    val: CallbackPhoneSettings[K]
  ) => {
    if (onChange) {
      onChange({ ...settings, [key]: val })
    }
  }

  const themeStyles = {
    'dark-behance': {
      container: 'bg-[#0A041A] text-white border-slate-800/80 shadow-xl',
      phoneText: 'text-white',
      btnCall: 'bg-[#3382F9] hover:bg-[#2563EB] text-white shadow-md shadow-[#3382F9]/30',
    },
    'ocean-blue': {
      container: 'bg-gradient-to-br from-[#1E3A8A] via-[#1E40AF] to-[#0F172A] text-white border-blue-600/40 shadow-xl',
      phoneText: 'text-white',
      btnCall: 'bg-white hover:bg-slate-100 text-[#1E3A8A] font-bold shadow-md',
    },
    'emerald-minimal': {
      container: 'bg-white text-slate-900 border-[#6DC786]/40 shadow-lg',
      phoneText: 'text-slate-900',
      btnCall: 'bg-[#15803D] hover:bg-[#166534] text-white shadow-md',
    },
    'glass-purple': {
      container: 'bg-[#120B2E]/90 backdrop-blur-xl text-white border-purple-500/30 shadow-xl',
      phoneText: 'text-white',
      btnCall: 'bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:brightness-110 text-white shadow-md',
    },
  }

  const currentTheme = themeStyles[settings?.styleTheme || 'dark-behance'] || themeStyles['dark-behance']

  return (
    <div className={`relative group ${className}`}>
      {/* Configuration Pill for Studio Mode */}
      {isEditable && (
        <div className="absolute -top-3 right-4 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowConfig(!showConfig)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white text-slate-700 hover:text-[#3382F9] shadow-md border border-slate-200 hover:border-[#3382F9]/50 transition-all cursor-pointer"
          >
            <Sliders className="w-3 h-3 text-[#3382F9]" />
            <span>{showConfig ? 'Close Settings' : 'Edit Callback Phone'}</span>
          </button>
        </div>
      )}

      {/* Main Callback Banner Container */}
      <div
        className={`rounded-3xl border transition-all relative overflow-hidden ${
          currentTheme.container
        } ${isMobilePreview ? 'p-4' : 'p-6 sm:p-7'}`}
      >
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex-1 space-y-3.5">
            {/* Hours & Status */}
            {settings?.hoursText ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-white/90 border border-white/10">
                  <Clock className="w-3 h-3 text-slate-300" />
                  <span>{settings.hoursText}</span>
                </span>
              </div>
            ) : null}

            {/* Callback Phone Display */}
            <div>
              <div className="text-xs uppercase tracking-wider font-semibold opacity-70 flex items-center gap-1.5 mb-1">
                <Headphones className="w-3.5 h-3.5 text-[#3382F9]" />
                <span>Direct Callback Line</span>
              </div>

              {isReal ? (
                <div className="flex items-center gap-3">
                  <a
                    href={`tel:${cleanTelNumber}`}
                    className={`text-2xl sm:text-3xl font-extrabold tracking-tight hover:underline flex items-center gap-2 ${currentTheme.phoneText}`}
                    title="Click to dial"
                  >
                    <span>{settings.displayFormattedNumber || settings.phoneNumber}</span>
                  </a>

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
              ) : (
                <div className="flex items-center gap-2 text-sm opacity-80 py-1">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs">
                    {settings?.phoneNumber
                      ? 'Placeholder / 555 number set — omitted from sent emails until a real number is provided.'
                      : 'No phone number configured — omitted from sent emails.'}
                  </span>
                </div>
              )}
            </div>

            {/* Action Button */}
            {isReal && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={`tel:${cleanTelNumber}`}
                  className={`inline-flex items-center gap-2 px-6 py-3 rounded-2xl font-bold text-sm transition-all cursor-pointer hover:scale-[1.02] active:scale-[0.98] ${currentTheme.btnCall}`}
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>{settings.callCtaText || 'Call us'}</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Configuration Drawer */}
      {isEditable && showConfig && (
        <div className="mt-4 p-5 rounded-3xl bg-white border border-slate-200 shadow-xl space-y-4 text-slate-800">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-[#3382F9]/10 text-[#3382F9] flex items-center justify-center">
                <Sliders className="w-4 h-4" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">
                Callback Phone Settings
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Phone Number
              </label>
              <input
                type="text"
                value={settings?.displayFormattedNumber || ''}
                onChange={(e) => updateSetting('displayFormattedNumber', e.target.value)}
                placeholder="+1 (415) 890-3829"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Dial Number (Raw Digits)
              </label>
              <input
                type="text"
                value={settings?.phoneNumber || ''}
                onChange={(e) => updateSetting('phoneNumber', e.target.value)}
                placeholder="+14158903829"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Must be at least 10 digits and not in the fictional 555 exchange.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Call CTA Text
              </label>
              <input
                type="text"
                value={settings?.callCtaText || ''}
                onChange={(e) => updateSetting('callCtaText', e.target.value)}
                placeholder="Call us"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hours / Availability (Optional)
              </label>
              <input
                type="text"
                value={settings?.hoursText || ''}
                onChange={(e) => updateSetting('hoursText', e.target.value)}
                placeholder="Monday - Friday, 9am - 5pm EST"
                className="w-full px-3 py-2 rounded-xl text-sm border border-slate-200 focus:outline-none focus:border-[#3382F9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visual Theme
              </label>
              <select
                value={settings?.styleTheme || 'dark-behance'}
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
        </div>
      )}
    </div>
  )
}
