'use client'

import { useEffect, useState, RefObject } from 'react'
import gsap from 'gsap'

export function useGsapEntrance(refs: (RefObject<HTMLElement | null> | null)[]) {
  useEffect(() => {
    const validElements = refs
      .map(r => r?.current)
      .filter((el): el is HTMLElement => el !== null && el !== undefined)

    if (validElements.length === 0) return

    gsap.set(validElements, { opacity: 0, y: 16 })
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
    
    validElements.forEach((el, i) => {
      tl.to(el, { opacity: 1, y: 0, duration: 0.55 }, i * 0.08)
    })

    return () => {
      tl.kill()
    }
    // Entrance animation should run once on mount, not re-fire on every
    // store update — `refs` is a fresh array literal on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function useCountUp(value: number, decimals = 0, suffix = '') {
  const [display, setDisplay] = useState('0' + suffix)

  useEffect(() => {
    const obj = { v: 0 }
    const tween = gsap.to(obj, {
      v: value,
      duration: 1.2,
      ease: 'power3.out',
      onUpdate: () => {
        const formatted = decimals
          ? obj.v.toFixed(decimals)
          : Math.round(obj.v).toLocaleString()
        setDisplay(formatted + suffix)
      },
    })

    return () => {
      tween.kill()
    }
  }, [value, decimals, suffix])

  return display
}

export function useBlobDrift(
  blob1Ref: RefObject<HTMLElement | null>,
  blob2Ref: RefObject<HTMLElement | null>,
  blob3Ref: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    const ctx = gsap.context(() => {
      if (blob1Ref.current) {
        gsap.to(blob1Ref.current, {
          x: '+=80',
          y: '-=60',
          duration: 14,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        })
      }
      if (blob2Ref.current) {
        gsap.to(blob2Ref.current, {
          x: '-=70',
          y: '+=90',
          duration: 18,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
          delay: 1,
        })
      }
      if (blob3Ref.current) {
        gsap.to(blob3Ref.current, {
          x: '+=60',
          y: '+=80',
          duration: 16,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
          delay: 2,
        })
      }
    })

    return () => ctx.revert()
  }, [blob1Ref, blob2Ref, blob3Ref])
}
