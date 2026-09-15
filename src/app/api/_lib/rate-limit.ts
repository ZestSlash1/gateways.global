import { NextRequest, NextResponse } from 'next/server'
import { RATE_LIMIT_CONFIGS, type RateLimitKey } from '@/lib/contracts'

interface MemoryRecord {
  count: number
  expiresAt: number
}

// In-memory store for dev/testing or when Upstash is unconfigured
const inMemoryStore = new Map<string, MemoryRecord>()

export function clearRateLimitMemoryStore() {
  inMemoryStore.clear()
}

/**
 * Extracts client IP from standard proxy/CDN headers.
 */
export function getClientIp(req: Request | NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0].trim()
    if (first) return first
  }
  const realIp = req.headers.get('x-real-ip')
  if (realIp && realIp.trim()) {
    return realIp.trim()
  }
  const cfConnectingIp = req.headers.get('cf-connecting-ip')
  if (cfConnectingIp && cfConnectingIp.trim()) {
    return cfConnectingIp.trim()
  }
  return '127.0.0.1'
}

/**
 * In-memory sliding/fixed window rate limit counter.
 */
export function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): { allowed: boolean; current: number; resetSeconds: number } {
  const now = Date.now()
  const record = inMemoryStore.get(key)

  if (!record || now >= record.expiresAt) {
    inMemoryStore.set(key, {
      count: 1,
      expiresAt: now + windowSeconds * 1000,
    })
    return { allowed: true, current: 1, resetSeconds: windowSeconds }
  }

  record.count += 1
  const resetSeconds = Math.max(1, Math.ceil((record.expiresAt - now) / 1000))
  const allowed = record.count <= limit

  return { allowed, current: record.count, resetSeconds }
}

export interface RateLimitResult {
  allowed: boolean
  current: number
  limit: number
  windowSeconds: number
  resetSeconds: number
  errorResponse: NextResponse | null
}

/**
 * Core rate limit checker:
 * Queries Upstash Redis REST endpoint if configured,
 * otherwise falls back cleanly to the in-memory window store.
 */
export async function checkRateLimit(
  keyType: RateLimitKey,
  identifier: string
): Promise<RateLimitResult> {
  const config = RATE_LIMIT_CONFIGS[keyType]
  const limit = config.limit
  const windowSeconds = config.windowSeconds

  let allowed = true
  let current = 1
  let resetSeconds = windowSeconds

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim()
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

  if (redisUrl && redisToken) {
    try {
      const cleanUrl = redisUrl.replace(/\/+$/, '')
      const windowSlot = Math.floor(Date.now() / (windowSeconds * 1000))
      const redisKey = `ratelimit:${keyType}:${identifier}:${windowSlot}`
      resetSeconds = Math.max(1, windowSeconds - (Math.floor(Date.now() / 1000) % windowSeconds))

      const res = await fetch(`${cleanUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', redisKey],
          ['EXPIRE', redisKey, windowSeconds * 2],
        ]),
        signal: AbortSignal.timeout(3000),
      })

      if (res.ok) {
        const json = (await res.json()) as Array<{ result: number }>
        current = typeof json?.[0]?.result === 'number' ? json[0].result : 1
        allowed = current <= limit
      } else {
        const mem = checkMemoryRateLimit(`${keyType}:${identifier}`, limit, windowSeconds)
        allowed = mem.allowed
        current = mem.current
        resetSeconds = mem.resetSeconds
      }
    } catch {
      const mem = checkMemoryRateLimit(`${keyType}:${identifier}`, limit, windowSeconds)
      allowed = mem.allowed
      current = mem.current
      resetSeconds = mem.resetSeconds
    }
  } else {
    const mem = checkMemoryRateLimit(`${keyType}:${identifier}`, limit, windowSeconds)
    allowed = mem.allowed
    current = mem.current
    resetSeconds = mem.resetSeconds
  }

  let errorResponse: NextResponse | null = null
  if (!allowed) {
    errorResponse = NextResponse.json(
      {
        error: 'Rate limit exceeded',
        code: 'RATE_LIMIT_EXCEEDED',
        limit,
        windowSeconds,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(resetSeconds),
        },
      }
    )
  }

  return {
    allowed,
    current,
    limit,
    windowSeconds,
    resetSeconds,
    errorResponse,
  }
}

/**
 * Enforces rate limit for incoming Next.js requests.
 */
export async function enforceRateLimit(
  req: Request | NextRequest,
  keyType: RateLimitKey,
  userIdOrCustomId?: string
): Promise<RateLimitResult> {
  const ip = getClientIp(req)
  const identifier = userIdOrCustomId || ip
  return await checkRateLimit(keyType, identifier)
}
