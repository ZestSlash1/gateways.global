'use client'

import { useRef } from 'react'
import { useBlobDrift } from '@/lib/gsap-hooks'

export function BgBlobs() {
  const blob1Ref = useRef<HTMLDivElement>(null)
  const blob2Ref = useRef<HTMLDivElement>(null)
  const blob3Ref = useRef<HTMLDivElement>(null)

  useBlobDrift(blob1Ref, blob2Ref, blob3Ref)

  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none -z-10 bg-[#f8fafc]">
      {/* Background radial gradient */}
      <div className="absolute inset-0 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:24px_24px] opacity-40" />

      {/* Blob 1 - Top Left Violet/Indigo */}
      <div
        ref={blob1Ref}
        className="blob-drift absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(99, 102, 241, 0.45) 0%, rgba(168, 85, 247, 0.25) 50%, transparent 70%)',
        }}
      />

      {/* Blob 2 - Center Right Cyan/Sky */}
      <div
        ref={blob2Ref}
        className="blob-drift absolute top-1/3 -right-32 w-[520px] h-[520px] rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(56, 189, 248, 0.4) 0%, rgba(20, 184, 166, 0.22) 50%, transparent 70%)',
        }}
      />

      {/* Blob 3 - Bottom Left Rose/Amber */}
      <div
        ref={blob3Ref}
        className="blob-drift absolute -bottom-32 left-1/4 w-[540px] h-[540px] rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(244, 63, 94, 0.32) 0%, rgba(251, 146, 60, 0.2) 50%, transparent 70%)',
        }}
      />
    </div>
  )
}
