'use client'

import React, { useState, useEffect } from 'react'
import LiquidGlass from 'liquid-glass-react'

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
  blurAmount = 0.1,
  saturation = 140,
  aberrationIntensity = 2,
  elasticity = 0.15,
  displacementScale = 60,
  padding,
  style,
  onClick,
  mouseContainer,
}: Props) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return (
      <div
        className={`glass ${className}`}
        style={{
          borderRadius: cornerRadius ? `${cornerRadius}px` : undefined,
          padding,
          ...style,
        }}
        onClick={onClick}
      >
        {children}
      </div>
    )
  }

  return (
    <LiquidGlass
      cornerRadius={cornerRadius}
      blurAmount={blurAmount}
      saturation={saturation}
      aberrationIntensity={aberrationIntensity}
      elasticity={elasticity}
      displacementScale={displacementScale}
      className={className}
      padding={padding}
      style={style}
      onClick={onClick}
      mouseContainer={mouseContainer}
    >
      {children}
    </LiquidGlass>
  )
}
