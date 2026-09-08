'use client'

import React from 'react'
import { Card } from '@/components/ui/card'

interface DeliveryMiniCardProps {
  label: string
  value: string
  subtext: string
  sparklineData: number[]
  trendColor?: 'emerald' | 'rose' | 'indigo'
}

export const DeliveryMiniCard = React.forwardRef<HTMLDivElement, DeliveryMiniCardProps>(
  ({ label, value, subtext, sparklineData, trendColor = 'emerald' }, ref) => {
    // Generate SVG path for sparkline
    const width = 120
    const height = 36
    const min = Math.min(...sparklineData)
    const max = Math.max(...sparklineData)
    const range = max - min || 1

    const points = sparklineData
      .map((val, idx) => {
        const x = (idx / (sparklineData.length - 1)) * width
        const y = height - ((val - min) / range) * (height - 8) - 4
        return `${x},${y}`
      })
      .join(' ')

    const strokeColor =
      trendColor === 'emerald'
        ? '#10b981'
        : trendColor === 'rose'
        ? '#f43f5e'
        : '#6366f1'

    const fillColor =
      trendColor === 'emerald'
        ? 'rgba(16, 185, 129, 0.12)'
        : trendColor === 'rose'
        ? 'rgba(244, 63, 94, 0.12)'
        : 'rgba(99, 102, 241, 0.12)'

    const areaPath = `M 0,${height} L ${points} L ${width},${height} Z`

    return (
      <Card
        ref={ref}
        className="card-opaque p-4 rounded-2xl flex items-center justify-between transition-all duration-200 hover:shadow-md"
      >
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block">
            {label}
          </span>
          <div className="text-xl font-bold text-slate-900 font-mono">{value}</div>
          <span className="text-[11px] text-slate-400 block">{subtext}</span>
        </div>

        <div className="w-[120px] h-[36px] shrink-0">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-full overflow-visible"
          >
            <defs>
              <linearGradient id={`grad-${label.replace(/\s+/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.3" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <path
              d={areaPath}
              fill={`url(#grad-${label.replace(/\s+/g, '')})`}
            />
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={points}
            />
          </svg>
        </div>
      </Card>
    )
  }
)

DeliveryMiniCard.displayName = 'DeliveryMiniCard'
