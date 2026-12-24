'use client'

import { useCallback, useEffect, useState } from 'react'
import { useCampaignStore } from '@/lib/campaign-store'
import { isSupabaseConfigured } from '@/lib/supabase'

/** Keep the last successful snapshot visible alongside an explicit stale warning. */
export function useOperationalData<T>(load: (signal: AbortSignal) => Promise<T>, interval = 15000) {
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<{ data?: T; error?: string; at?: number }>({})
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    let busy = false
    const run = async () => {
      if (busy) return
      busy = true
      try {
        const data = await load(controller.signal)
        if (!controller.signal.aborted) setSnapshot({ data, at: Date.now() })
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Unable to retrieve data'
        if (!controller.signal.aborted) setSnapshot(previous => ({ ...previous, error }))
      } finally {
        busy = false
      }
    }
    const whenVisible = () => { if (document.visibilityState === 'visible') void run() }
    void run()
    const timer = window.setInterval(whenVisible, interval)
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [load, interval, revision])
  return { ...snapshot, refresh }
}

async function refreshCampaigns() {
  if (!isSupabaseConfigured) throw new Error('Campaign data is not configured.')
  await useCampaignStore.getState().loadRealData()
  return true
}

export function useCampaignRefresh() {
  return useOperationalData(refreshCampaigns)
}
