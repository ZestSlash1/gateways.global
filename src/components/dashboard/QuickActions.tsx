'use client'

import React from 'react'
import Link from 'next/link'
import {
  CalendarPlus,
  ArrowDownToLine,
  Palette,
  BarChart3,
  MoreVertical,
} from 'lucide-react'

interface QuickActionsProps {
  onImportClick?: () => void
}

export function QuickActions({ onImportClick }: QuickActionsProps) {
  const actions = [
    {
      title: 'Create Campaign',
      description: 'Start new blast',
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
      bgClass: 'bg-[#E8F8EE] hover:bg-[#D1F2DD] text-[#2E8B57]',
      borderClass: 'border-[#6DC786]/25',
      iconBg: 'bg-[#6DC786]/15 text-[#1E723D]',
    },
    {
      title: 'Design Template',
      description: 'Custom layouts',
      icon: Palette,
      href: '/campaigns/new?step=content',
      bgClass: 'bg-[#F4EFFE] hover:bg-[#EAE0FD] text-[#7C3AED]',
      borderClass: 'border-[#7C3AED]/20',
      iconBg: 'bg-[#7C3AED]/10 text-[#7C3AED]',
    },
    {
      title: 'View Reports',
      description: 'Deep telemetry',
      icon: BarChart3,
      href: '/analytics',
      bgClass: 'bg-[#FEF4E6] hover:bg-[#FEE9CC] text-[#D97706]',
      borderClass: 'border-[#F79009]/20',
      iconBg: 'bg-[#F79009]/15 text-[#B45309]',
    },
  ]

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Quick actions
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            You can take quick action at a time.
          </p>
        </div>
        <button
          type="button"
          className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {/* 2x2 Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {actions.map((act) => {
          const Icon = act.icon
          const content = (
            <div
              className={`p-3 rounded-2xl border transition-all duration-150 flex flex-col justify-between h-24 ${act.bgClass} ${act.borderClass} group cursor-pointer`}
            >
              <div
                className={`w-7 h-7 rounded-xl flex items-center justify-center ${act.iconBg} transition-transform duration-200 group-hover:scale-110`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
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
              <Link key={act.title} href={act.href}>
                {content}
              </Link>
            )
          }

          return (
            <button
              key={act.title}
              type="button"
              onClick={act.onClick}
              className="text-left w-full"
            >
              {content}
            </button>
          )
        })}
      </div>
    </div>
  )
}
