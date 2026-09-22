/**
 * The layers send readiness is grouped into. Kept separate from
 * readiness-check.ts (which does server-side DNS lookups) so client
 * components can import it.
 */
export type ReadinessLayer = 'domain' | 'infra' | 'sending' | 'placement'

export const READINESS_LAYERS: { id: ReadinessLayer; title: string; description: string }[] = [
  { id: 'domain', title: 'Domain', description: 'Authentication records and blocklists' },
  { id: 'infra', title: 'Infrastructure', description: 'Sending IP identity' },
  { id: 'sending', title: 'Sending', description: 'Volume, bounces and opt-outs' },
  { id: 'placement', title: 'Placement', description: 'Where test sends actually land' },
]
