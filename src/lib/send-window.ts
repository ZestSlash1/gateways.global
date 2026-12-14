/**
 * Daily send window for campaign mail.
 *
 * Mail goes out on US weekdays from 16:00 IST (06:30 US Eastern while DST is
 * in effect) until 15:00 US Pacific, paced evenly across that window, instead
 * of each mailbox dumping its whole daily warmup allowance the moment the UTC
 * day rolls over. The whole window falls inside one UTC day, so it lines up
 * with the warmup counters (sent_today resets at 00:00 UTC).
 */

export const SEND_WINDOW = {
  start: { hour: 16, minute: 0, timeZone: 'Asia/Kolkata' },
  end: { hour: 15, minute: 0, timeZone: 'America/Los_Angeles' },
  /** The calendar day (and weekday check) follows US Eastern time. */
  dayTimeZone: 'America/New_York',
  /** 0 = Sunday ... 6 = Saturday */
  weekdays: [1, 2, 3, 4, 5],
  /** At most this many sends per mailbox per scheduler tick, so catching up after downtime can't burst. */
  maxPerTick: 2,
} as const

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
  }
}

/** The UTC instant at which the wall clock in `timeZone` reads year-month-day hour:minute. */
function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const p = zonedParts(new Date(guess), timeZone)
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - guess
  return new Date(guess - offset)
}

export interface SendWindowState {
  open: boolean
  start: Date
  end: Date
  /** 0 before the window, 1 after it. */
  elapsedFraction: number
}

export interface SendWindowOptions {
  bypassSendWindow?: boolean
}

export function getSendWindow(now: Date = new Date(), options?: SendWindowOptions): SendWindowState {
  const isBypassed = process.env.BYPASS_SEND_WINDOW === 'true' || Boolean(options?.bypassSendWindow)
  if (isBypassed) {
    return {
      open: true,
      start: new Date(now.getTime() - 3600000),
      end: new Date(now.getTime() + 3600000),
      elapsedFraction: 1,
    }
  }

  const day = zonedParts(now, SEND_WINDOW.dayTimeZone)
  const { start: s, end: e } = SEND_WINDOW
  const start = zonedTimeToUtc(day.year, day.month, day.day, s.hour, s.minute, s.timeZone)
  const end = zonedTimeToUtc(day.year, day.month, day.day, e.hour, e.minute, e.timeZone)
  const isWeekday = (SEND_WINDOW.weekdays as readonly number[]).includes(day.weekday)
  const t = now.getTime()
  const open = isWeekday && t >= start.getTime() && t < end.getTime()
  const elapsedFraction = Math.min(1, Math.max(0, (t - start.getTime()) / (end.getTime() - start.getTime())))
  return { open, start, end, elapsedFraction }
}

/**
 * How many emails a mailbox may send right now: its share of today's cap
 * that is "due" by this point in the window, minus what it already sent,
 * capped per tick. 0 outside the window.
 */
export function sendWindowAllowance(input: {
  cap: number
  sentToday: number
  now?: Date
  bypassSendWindow?: boolean
}): number {
  const isBypassed = process.env.BYPASS_SEND_WINDOW === 'true' || Boolean(input.bypassSendWindow)
  const window = getSendWindow(input.now, { bypassSendWindow: isBypassed })
  if (!window.open) return 0
  const due = Math.ceil(input.cap * window.elapsedFraction)
  return Math.max(0, Math.min(due - input.sentToday, SEND_WINDOW.maxPerTick))
}
