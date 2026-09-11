'use client'

import React, { useRef, useState } from 'react'

interface Props {
  children: React.ReactNode
  className?: string
  cornerRadius?: number
  blurAmount?: number
  saturation?: number
  aberrationIntensity?: number
  elasticity?: number
  displacementScale?: number
  padding?: string
  style?: React.CSSProperties
  onClick?: () => void
  mouseContainer?: React.RefObject<HTMLElement | null> | null
}

export function LiquidGlassWrapper({
  children,
  className = '',
  cornerRadius = 0,
  padding,
  style,
  onClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null)

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    })
  }

  const handleMouseLeave = () => {
    setMousePos(null)
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`glass relative overflow-hidden transition-all duration-200 ${className}`}
      style={{
        borderRadius: cornerRadius ? `${cornerRadius}px` : undefined,
        padding,
        ...style,
      }}
      onClick={onClick}
    >
      {/* Dynamic specular light reflection track */}
      {mousePos && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-300 -z-10"
          style={{
            background: `radial-gradient(400px circle at ${mousePos.x}px ${mousePos.y}px, rgba(255, 255, 255, 0.25), transparent 70%)`,
          }}
        />
      )}
      {children}
    </div>
  )
}
