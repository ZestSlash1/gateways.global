'use client'

import React from 'react'
import { Maximize2, TrendingUp } from 'lucide-react'

interface ReputationGaugeProps {
  score?: number
}

export function ReputationGauge({ score = 0 }: ReputationGaugeProps) {
  // Semi-circle SVG path math
  const radius = 68
  const strokeWidth = 12
  const circumference = Math.PI * radius // 180 deg
  const offset = circumference - (score / 100) * circumference

  return (
    <div className="dispatch-card p-5">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-bold text-sm text-slate-900 tracking-tight">
            Reputation Score
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            See your details reputation score.
          </p>
        </div>
        <button
          type="button"
          className="p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
          title="Expand View"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Score and Good! Status Pill */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-slate-600">Rate</span>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EBF3FE] text-[#3382F9] border border-[#3382F9]/20">
          {score >= 70 ? 'Good!' : score >= 40 ? 'Fair' : 'Needs Work'}
        </span>
      </div>

      {/* Semi-Circular SVG Gauge Meter */}
      <div className="relative flex flex-col items-center justify-center my-2">
        <svg
          width="180"
          height="105"
          viewBox="0 0 180 105"
          className="overflow-visible"
        >
          <defs>
            {/* Crimson/Magenta to Rose Gradient */}
            <linearGradient id="gaugeGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#BE123C" />
            </linearGradient>

            {/* Subtle inner track gradient */}
            <linearGradient id="trackGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
          </defs>

          {/* Background Arc */}
          <path
            d="M 20 95 A 70 70 0 0 1 160 95"
            fill="none"
            stroke="url(#trackGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          {/* Dotted secondary guide arc */}
          <path
            d="M 28 95 A 62 62 0 0 1 152 95"
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />

          {/* Filled Active Score Arc */}
          <path
            d="M 20 95 A 70 70 0 0 1 160 95"
            fill="none"
            stroke="url(#gaugeGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-1000 ease-out"
          />

          {/* Indicator Dot at current point */}
          <circle
            cx="145"
            cy="46"
            r="4"
            fill="#BE123C"
            stroke="#FFFFFF"
            strokeWidth="2"
            className="shadow-sm"
          />
        </svg>

        {/* Center Percentage Display */}
        <div className="absolute bottom-1 flex flex-col items-center">
          <span className="text-2xl font-extrabold tracking-tight text-[#E11D48]">
            {score.toFixed(1)}
            <span className="text-base font-bold text-slate-400">%</span>
          </span>
        </div>
      </div>

      {/* Footer Banner */}
      <div className="mt-3 p-2.5 rounded-xl bg-[#E8F8EE] border border-[#6DC786]/20 flex items-center gap-2">
        <div className="w-5 h-5 rounded-lg bg-[#6DC786]/20 text-[#2E8B57] flex items-center justify-center shrink-0">
          <TrendingUp className="w-3 h-3" />
        </div>
        <p className="text-[10px] text-slate-700 leading-tight">
          Reputation Score is auto generated based on recent engagements{' '}
          <span className="font-bold text-[#2E8B57]">
            {score.toFixed(1)}% {score >= 70 ? 'high performance' : score >= 40 ? 'moderate performance' : 'needs attention'}
          </span>
        </p>
      </div>
    </div>
  )
}
