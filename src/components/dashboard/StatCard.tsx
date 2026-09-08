'use client'

import React from 'react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useCountUp } from '@/lib/gsap-hooks'
import { ArrowUpRight, ArrowDownRight, LucideIcon } from 'lucide-react'

interface StatCardProps {
  label: string
  value: number
  decimals?: number
  suffix?: string
  delta: string
  deltaType?: 'positive' | 'negative' | 'neutral'
  icon?: LucideIcon
  subtitle?: string
}

export const StatCard = React.forwardRef<HTMLDivElement, StatCardProps>(
  (
    {
      label,
      value,
      decimals = 0,
      suffix = '',
      delta,
      deltaType = 'positive',
      icon: Icon,
      subtitle,
    },
    ref
  ) => {
    const formattedValue = useCountUp(value, decimals, suffix)

    return (
      <Card
        ref={ref}
        className="card-opaque p-5 rounded-2xl transition-all duration-200 hover:shadow-md hover:border-slate-300"
      >
        <div className="flex items-start justify-between">
          <span className="text-xs font-medium text-slate-500">{label}</span>
          {Icon && (
            <div className="p-2 rounded-xl bg-slate-50 text-slate-600 border border-slate-100">
              <Icon className="w-4 h-4" />
            </div>
          )}
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-mono">
            {formattedValue}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs">
          <Badge
            variant="outline"
            className={`text-[11px] font-medium inline-flex items-center gap-1 border ${
              deltaType === 'positive'
                ? 'bg-emerald-50/80 text-emerald-700 border-emerald-200'
                : deltaType === 'negative'
                ? 'bg-rose-50/80 text-rose-700 border-rose-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {deltaType === 'positive' ? (
              <ArrowUpRight className="w-3 h-3" />
            ) : deltaType === 'negative' ? (
              <ArrowDownRight className="w-3 h-3" />
            ) : null}
            {delta}
          </Badge>
          {subtitle && (
            <span className="text-[11px] text-slate-400">{subtitle}</span>
          )}
        </div>
      </Card>
    )
  }
)

StatCard.displayName = 'StatCard'
