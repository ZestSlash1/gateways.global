import React from 'react'

interface DispatchLogoProps {
  variant?: 'full' | 'icon' | 'badge'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function DispatchLogo({
  variant = 'full',
  size = 'md',
  className = '',
}: DispatchLogoProps) {
  // Dimensions based on size
  const iconSizes = {
    sm: { box: 28, scale: 'w-7 h-7' },
    md: { box: 36, scale: 'w-9 h-9' },
    lg: { box: 44, scale: 'w-11 h-11' },
  }

  const { box, scale } = iconSizes[size]

  // Custom Artistry SVG Mark:
  // "The Supersonic Origami Fold" - An envelope flap evolving into a hypersonic delivery vector,
  // set against a Black Russian (#0A041A) rounded pebble with gradient-lit geometric facets.
  const LogoIcon = (
    <div
      className={`relative ${scale} shrink-0 rounded-[10px] sm:rounded-[12px] bg-[#0A041A] p-1.5 shadow-[0_4px_14px_rgba(10,4,26,0.22)] flex items-center justify-center overflow-hidden border border-white/10 group`}
    >
      {/* Specular inner glow */}
      <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/5 to-white/20 pointer-events-none" />

      <svg
        width={box}
        height={box}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full transform transition-transform duration-300 group-hover:scale-105"
      >
        <defs>
          {/* Main Primary Wing Gradient: Bleu de France to vibrant indigo */}
          <linearGradient id="primaryWing" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3382F9" />
            <stop offset="1" stopColor="#1E40AF" />
          </linearGradient>

          {/* Accent Origami Fold: Rich Orange to Coral */}
          <linearGradient id="accentFold" x1="12" y1="8" x2="32" y2="28" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F79009" />
            <stop offset="1" stopColor="#FB6514" />
          </linearGradient>

          {/* Deliverability Beacon: Rare Green */}
          <linearGradient id="deliverBeacon" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#6DC786" />
            <stop offset="1" stopColor="#34D399" />
          </linearGradient>
        </defs>

        {/* Back wing facet */}
        <path
          d="M7 28L20 8L33 28L20 22L7 28Z"
          fill="url(#primaryWing)"
          opacity="0.85"
        />

        {/* Left folded origami plane */}
        <path
          d="M7 28L20 8L20 22L7 28Z"
          fill="#3382F9"
        />

        {/* Dynamic dynamic lightning/fold vector in Rich Orange */}
        <path
          d="M20 8L33 28L22 23L20 8Z"
          fill="url(#accentFold)"
        />

        {/* Center crisp spine / envelope crease */}
        <path
          d="M20 8V22"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeOpacity="0.8"
        />

        {/* Deliverability verification node (Rare Green orb) */}
        <circle
          cx="20"
          cy="28"
          r="2.5"
          fill="url(#deliverBeacon)"
        />
      </svg>
    </div>
  )

  if (variant === 'icon') {
    return <div className={`inline-flex items-center ${className}`}>{LogoIcon}</div>
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      {LogoIcon}

      <div className="flex flex-col">
        <div className="flex items-center gap-1.5">
          <span className="font-bold tracking-tight text-slate-900 text-lg leading-tight font-sans">
            Dispatch
          </span>
          <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase bg-[#EBF3FE] text-[#3382F9] border border-[#3382F9]/20">
            SaaS
          </span>
        </div>
        <span className="text-[10px] font-medium text-slate-400 tracking-wide">
          Bulk Email & Inbound Telemetry
        </span>
      </div>
    </div>
  )
}
