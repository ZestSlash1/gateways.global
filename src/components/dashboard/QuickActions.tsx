'use client'

import React from 'react'
import Link from 'next/link'
import {
  CalendarPlus,
  ArrowDownToLine,
  Server,
  BarChart3,
} from 'lucide-react'

interface QuickActionsProps {
  onImportClick?: () => void
  /** 'card': titled 2x2 card (narrow columns). 'strip': one full-width row of four. */
  variant?: 'card' | 'strip'
}

export function QuickActions({ onImportClick, variant = 'card' }: QuickActionsProps) {
  const strip = variant === 'strip'
  const actions = [
    {
      title: 'Create Campaign',
      description: 'Start a new send',
      icon: CalendarPlus,
      href: '/campaigns/new',
      bgClass: 'bg-[#EBF3FE] hover:bg-[#D8E8FE] text-[#3382F9]',
      borderClass: 'border-[#3382F9]/20',
      iconBg: 'bg-[#3382F9]/10 text-[#3382F9]',
    },
    {
      title: 'Import Contacts',
      description: 'Upload CSV/list',
      icon: ArrowDownToLine,
      href: onImportClick ? undefined : '/leads',
      onClick: onImportClick,
      bgClass: 'bg-success-subtle hover:bg-[#D1F2DD] text-success-strong',
      borderClass: 'border-[#6DC786]/25',
      iconBg: 'bg-success/15 text-success-strong',
    },
    {
      title: 'Mailboxes',
      description: 'Caps, pause, test login',
      icon: Server,
      href: '/manage',
      bgClass: 'bg-[#F4EFFE] hover:bg-[#EAE0FD] text-[#7C3AED]',
      borderClass: 'border-[#7C3AED]/20',
      iconBg: 'bg-[#7C3AED]/10 text-[#7C3AED]',
    },
    {
      title: 'View Reports',
      description: 'Sends and results',
      icon: BarChart3,
      href: '/analytics',
      bgClass: 'bg-warning-subtle hover:bg-[#FEE9CC] text-warning-strong',
      borderClass: 'border-[#F79009]/20',
      iconBg: 'bg-warning/15 text-warning-strong',
    },
  ]

  return (
    <div className={strip ? 'dispatch-card p-2.5' : 'dispatch-card p-5'}>
      {!strip && (
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              Quick actions
            </h3>
          </div>
        </div>
      )}

      <div className={strip ? 'grid grid-cols-2 md:grid-cols-4 gap-2.5' : 'grid grid-cols-2 gap-2.5'}>
        {actions.map((act) => {
          const Icon = act.icon
          const content = (
            <div
              className={`p-3 rounded-2xl border transition-all duration-150 flex group cursor-pointer ${
                strip ? 'items-center gap-3 h-full' : 'flex-col justify-between h-24'
              } ${act.bgClass} ${act.borderClass}`}
            >
              <div
                className={`${strip ? 'w-9 h-9' : 'w-7 h-7'} shrink-0 rounded-xl flex items-center justify-center ${act.iconBg} transition-transform duration-200 group-hover:scale-110`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="block font-bold text-xs leading-tight text-slate-900 group-hover:text-black">
                  {act.title}
                </span>
                <span className="text-[10px] text-slate-500 line-clamp-1">
                  {act.description}
                </span>
              </div>
            </div>
          )

          if (act.href) {
            return (
              <Link key={act.title} href={act.href} className="block h-full">
                {content}
              </Link>
            )
          }

          return (
            <button
              key={act.title}
              type="button"
              onClick={act.onClick}
              className="text-left w-full h-full"
            >
              {content}
            </button>
          )
        })}
      </div>
    </div>
  )
}
