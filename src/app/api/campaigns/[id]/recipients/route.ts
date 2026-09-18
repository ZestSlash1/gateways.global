import { NextRequest, NextResponse } from 'next/server'
import { fetchBlastQueueRows } from '@/lib/supabase'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || undefined
  const search = searchParams.get('search') || undefined
  const limit = Number(searchParams.get('limit')) || 100

  const rows = await fetchBlastQueueRows({
    campaignId: id,
    status,
    search,
    limit,
  })

  return NextResponse.json({
    recipients: rows,
    total: rows.length,
  })
}
