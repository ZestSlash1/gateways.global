# Antigravity Runbook — Production Dashboard Build

Turns the `conduit-dashboard-glass.html` demo into a real Next.js app with
shadcn/ui, GSAP, and true liquid-glass refraction. Everything below can be
run today — it doesn't depend on the client's domain.

---

## Phase 1 — Scaffold

```bash
npx create-next-app@latest conduit-dashboard \
  --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"
cd conduit-dashboard

npx shadcn@latest init -d
npx shadcn@latest add button card input select sheet table badge \
  tabs separator dialog dropdown-menu skeleton tooltip

npm install gsap liquid-glass-react
```

`liquid-glass-react` (github.com/rdev/liquid-glass-react) is the real
refraction implementation — proper edge bending, chromatic aberration,
elasticity, all configurable, actively maintained. Use it for the sidebar,
the settings Sheet, and the Go Live button.

If it's ever too heavy for a given surface, the fallback is
`LeonardSEO/liquid-glass-react` — a ~5KB single-SVG-filter version with an
included `SKILL.md` written specifically to be handed to a coding agent
(literally built for this workflow). Good for smaller elements like pill
badges or the date-range selector.

---

## Phase 2 — Project structure

```
src/
  app/
    layout.tsx              # fonts (Inter), <BgBlobs/>, global glass filter defs
    page.tsx                 # Overview (Email Analytics)
    manage/page.tsx           # Manage tab
  components/
    layout/
      Sidebar.tsx             # glass panel, nav state via usePathname
      Topbar.tsx
      BgBlobs.tsx             # 3 animated gradient blobs, GSAP-driven drift
    dashboard/
      StatCard.tsx            # label, value, delta badge — GSAP count-up on mount
      DeliveryMiniCard.tsx     # sparkline via shadcn Chart (recharts) or custom SVG
      RampChart.tsx            # line chart, ramp stages on x-axis
      EngagementFunnel.tsx     # animated bar funnel
      PipelineStrip.tsx        # 5-node flow, animated dots when live
      ManageTable.tsx           # shadcn <Table>, ramp log rows
    settings/
      SettingsSheet.tsx        # shadcn <Sheet> + LiquidGlass wrapper
      GoLiveButton.tsx          # disabled-state logic, triggers launch sequence
      LaunchSequence.tsx        # shadcn <Dialog> + GSAP timeline, steps from webhook
  lib/
    campaign-store.ts          # zustand or React context: domain, ramp day, live state
    gsap-hooks.ts               # useGsapEntrance(), useCountUp() reusable hooks
  styles/
    glass.css                   # liquid-glass filter defs + .glass utility class
```

---

## Phase 3 — Liquid glass setup

```tsx
// src/components/layout/Sidebar.tsx
import LiquidGlass from 'liquid-glass-react'

export function Sidebar() {
  return (
    <LiquidGlass
      borderRadius={0}
      blur={14}
      chromaticAberration={0.4}
      elasticity={0.15}
      className="h-screen w-[238px] border-r border-white/40"
    >
      {/* nav content — same structure as the HTML demo */}
    </LiquidGlass>
  )
}
```

Apply the same wrapper to `SettingsSheet.tsx` (glass panel over the blob
background — this is the best showcase moment) and to `GoLiveButton.tsx`
(subtle glass surface under the green gradient, elasticity on press).

**Don't** wrap every card in glass — per the demo, glass is reserved for
navigation chrome (sidebar, settings sheet, floating buttons); content cards
stay opaque white. Overusing refraction on data-dense surfaces hurts
readability and defeats the "modern, not gimmicky" goal.

---

## Phase 4 — GSAP patterns to port over

All three animation moments from the HTML demo, as reusable hooks:

```tsx
// lib/gsap-hooks.ts
export function useGsapEntrance(refs: RefObject<HTMLElement>[]) {
  useEffect(() => {
    gsap.set(refs.map(r => r.current), { opacity: 0, y: 16 })
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
    refs.forEach((r, i) => tl.to(r.current, { opacity: 1, y: 0, duration: 0.55 }, i * 0.08))
    return () => { tl.kill() }
  }, [])
}

export function useCountUp(value: number, decimals = 0) {
  const [display, setDisplay] = useState('0')
  useEffect(() => {
    const obj = { v: 0 }
    gsap.to(obj, {
      v: value, duration: 1.1, ease: 'power3.out',
      onUpdate: () => setDisplay(decimals ? obj.v.toFixed(decimals) : Math.round(obj.v).toLocaleString())
    })
  }, [value])
  return display
}
```

The launch sequence timeline (step-by-step checkmarks, `back.out` bounce on
completion, the "Live" badge reveal) ports directly from the demo's
`goLiveBtn` click handler — same GSAP timeline API in React, just triggered
from a `useMutation`/webhook call instead of a `setTimeout` chain.

---

## Phase 5 — Wire to real data

Replace the demo's hardcoded mock values with:
- `StatCard`, `DeliveryMiniCard`, `RampChart`, `EngagementFunnel` → fetch
  from Supabase (`send_stats` table from the infra runbook) via a server
  component or SWR/React Query on the client
- `ManageTable` → Supabase `campaigns` + `send_stats` join
- `GoLiveButton` → calls the `POST /webhook/go-live` n8n endpoint specified
  in the infra runbook's Phase 6; the `LaunchSequence` dialog polls job
  status (or subscribes via Supabase Realtime) and maps each response step
  to the matching GSAP timeline step

---

## Phase 6 — Deploy

```bash
npm run build
# Vercel (simplest) or self-hosted via the existing Caddy reverse proxy on falcon
vercel deploy --prod
# — or, self-hosted —
# pm2 start npm --name conduit-dashboard -- start
# Caddy: reverse_proxy dashboard.<yourdomain> localhost:3000
```

---

## Checklist

- [ ] `create-next-app` + shadcn init complete
- [ ] `liquid-glass-react` applied to Sidebar, SettingsSheet, GoLiveButton only
- [ ] GSAP entrance, count-up, and launch-sequence hooks ported
- [ ] Supabase queries replacing all mock data
- [ ] Go Live wired to the real n8n webhook (infra runbook Phase 6)
- [ ] Deployed and reachable before the client's domain go-live date
