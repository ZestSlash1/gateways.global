import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  const webhookUrl = process.env.N8N_GO_LIVE_WEBHOOK

  if (!webhookUrl) {
    return NextResponse.json({ error: 'N8N_GO_LIVE_WEBHOOK is not configured' }, { status: 501 })
  }

  const body = await request.json().catch(() => ({}))

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const text = await res.text().catch(() => '')
    return NextResponse.json({ ok: res.ok, status: res.status, body: text }, { status: res.ok ? 200 : 502 })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 })
  }
}
