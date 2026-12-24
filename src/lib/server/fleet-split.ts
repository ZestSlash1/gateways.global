/**
 * Pure math for splitting a master lead list across Dots (no I/O, so it
 * can be unit-tested on its own). Used by fleet-distribution.ts.
 */

export interface DotCapacity {
  /** Today's mailbox warmup cap. */
  cap: number
  /** Sends a day this Dot actually gets: its cap, scaled down when its domain's cap is shared and smaller. */
  dailyCapacity: number
  /** What it can still send today (after today's sends and the domain's remaining cap). */
  remainingToday: number
  /** Where its warmup ramp is headed. */
  targetCap: number
  rampDay: number
  consecutiveCleanDays: number
  /** Bounces / sends yesterday; 0 when nothing went out. */
  bounceRateYesterday: number
  complaintRateYesterday: number
}

/**
 * How much of the list this Dot should get, relative to the other Dots. Only
 * ratios matter: shares are `total * weight / sum(weights)`. Return 0 to give
 * a Dot nothing even though it can send.
 */
export function distributionWeight(capacity: DotCapacity): number {
  // Proportional to real sending speed, so every Dot finishes around the same
  // day. Bounce health isn't weighed here: the warmup job already steps a
  // bouncing mailbox's cap back, which lowers its dailyCapacity.
  return capacity.dailyCapacity
}

export interface PlannedDot {
  dotId: string
  displayName: string
  email: string
  capacity: DotCapacity
  selected: boolean
  weight: number
  share: number
  /** Sending days to work through `share` at today's capacity. */
  estimatedDays: number
}

export interface ExcludedDot {
  dotId: string
  displayName: string
  email: string
  reason: string
}

export interface DistributionPlan {
  leadCount: number
  dots: PlannedDot[]
  excluded: ExcludedDot[]
  /** Combined sends a day across the selected Dots. */
  dailyCapacity: number
  /** Sending days until the whole list has gone out (the slowest Dot). */
  estimatedDays: number
}

/**
 * Splits `total` into integer shares proportional to `weights` (largest
 * remainder), so the shares always add up to exactly `total`.
 */
export function splitByWeight(total: number, weights: number[]): number[] {
  const safe = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0))
  const sum = safe.reduce((a, b) => a + b, 0)
  if (total <= 0 || sum <= 0) return safe.map(() => 0)
  const exact = safe.map((w) => (total * w) / sum)
  const shares = exact.map(Math.floor)
  let left = total - shares.reduce((a, b) => a + b, 0)
  const byRemainder = exact
    .map((x, i) => ({ i, r: x - Math.floor(x) }))
    .filter(({ i }) => safe[i] > 0)
    .sort((a, b) => b.r - a.r)
  for (let k = 0; left > 0; k = (k + 1) % byRemainder.length, left--) shares[byRemainder[k].i]++
  return shares
}

/**
 * Deals `items` out so bucket i gets shares[i] of them, and every bucket gets
 * the same mix of `groupOf` (the recipient's mail provider): each provider's
 * leads are split across buckets in proportion to what each still needs. So no
 * Dot ends up with all the @aol.com rows. (A single weighted round-robin over
 * an interleaved list aliases with the provider pattern: a 3:2:1 split handed
 * one Dot 15 Gmail, 0 Yahoo and 30 corporate addresses.)
 */
export function dealByShares<T>(items: T[], shares: number[], groupOf: (item: T) => string = () => ''): T[][] {
  const total = shares.reduce((a, b) => a + b, 0)
  const groups = new Map<string, T[]>()
  for (const item of items.slice(0, total)) {
    const key = groupOf(item)
    const list = groups.get(key)
    if (list) list.push(item)
    else groups.set(key, [item])
  }

  // splitByWeight(n, remaining) never gives a bucket more than it still needs
  // (n * r / R <= r whenever n <= R), so every bucket ends at exactly its share.
  const remaining = [...shares]
  const parts: T[][][] = shares.map(() => [])
  for (const list of groups.values()) {
    const split = splitByWeight(list.length, remaining)
    let at = 0
    split.forEach((n, i) => {
      parts[i].push(list.slice(at, at + n))
      at += n
      remaining[i] -= n
    })
  }

  // Alternate providers inside each bucket so its sends aren't all Gmail first.
  return parts.map((lists) => {
    const out: T[] = []
    const longest = Math.max(0, ...lists.map((l) => l.length))
    for (let k = 0; k < longest; k++) for (const l of lists) if (k < l.length) out.push(l[k])
    return out
  })
}

/** Sending days to get through `share`: today's remainder first, then full days. */
export function estimateDays(share: number, capacity: Pick<DotCapacity, 'dailyCapacity' | 'remainingToday'>): number {
  if (share <= 0) return 0
  if (share <= capacity.remainingToday) return 1
  if (capacity.dailyCapacity <= 0) return Infinity
  return (capacity.remainingToday > 0 ? 1 : 0) + Math.ceil((share - capacity.remainingToday) / capacity.dailyCapacity)
}

