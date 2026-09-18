'use client'

import React, { useEffect } from 'react'
import { CampaignsTableView } from '@/components/campaigns/CampaignsTableView'
import { useCampaignStore } from '@/lib/campaign-store'

export default function CampaignsPage() {
  const loadRealData = useCampaignStore((state) => state.loadRealData)

  useEffect(() => {
    loadRealData()
  }, [loadRealData])

  return (
    <div className="space-y-6 pb-12">
      <CampaignsTableView />
    </div>
  )
}

