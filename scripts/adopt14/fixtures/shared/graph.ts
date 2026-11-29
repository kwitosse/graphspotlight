import type { RawGraph } from '@graphspotlight/core'

/** 16 services on a ring plus a hub: large enough for distinct hover targets. */
const ids = Array.from({ length: 16 }, (_, index) => `s${index}`)
export const graph: RawGraph<{ team: string }> = {
  nodes: [
    { id: 'hub', label: 'Hub', data: { team: 'core' } },
    ...ids.map((id, index) => ({
      id,
      label: `Service ${index}`,
      data: { team: index % 2 === 0 ? 'north' : 'south' }
    }))
  ],
  edges: ids.flatMap((id, index) => [
    { id: `hub-${id}`, source: 'hub', target: id },
    { id: `${id}-next`, source: id, target: ids[(index + 1) % ids.length]! }
  ])
}

/** Marks the page ready once the first layout run completed (Playwright waits on it). */
export function markReadyOnLayout(api: {
  getEngine(): {
    onLifecycle(type: 'layout:completed', listener: () => void): () => void
  } | null
}): void {
  const off = api.getEngine()?.onLifecycle('layout:completed', () => {
    off?.()
    document.body.dataset.ready = 'true'
  })
}
