import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'

// Test-only page: a node label whose artifact layoutCenter was accepted at
// zoom 1 with a tight gap and is blocked by its node at a smaller zoom.
const container = document.querySelector<HTMLDivElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const renderer = new CanvasGraphRenderer({
  pixelRatio: () => 1,
  labels: { mode: 'placement' }
})
renderer.mount(container)
renderer.resize({ width: 300, height: 200 })

function snapshot(
  zoom: number,
  layoutCenter?: { x: number; y: number }
): RenderSnapshot {
  return {
    viewport: createViewport({
      width: 300,
      height: 200,
      center: { x: 0, y: 0 },
      zoom
    }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [
      {
        id: 'gateway',
        key: 'gateway',
        position: { x: 0, y: 0 },
        radius: 20,
        size: { width: 40, height: 40 },
        attributes: {},
        needsLayout: false,
        style: { ...DEFAULT_RENDER_THEME.node, radius: 20 }
      }
    ],
    edges: [],
    labels: [
      {
        id: 'node:gateway:label',
        ownerType: 'node',
        ownerId: 'gateway',
        ownerKey: 'gateway',
        text: 'Gateway',
        position: { x: 0, y: 0 },
        style: DEFAULT_RENDER_THEME.label,
        ...(layoutCenter ? { layoutCenter } : {})
      }
    ]
  }
}

function run(zoom: number) {
  // Accepted center at zoom 1: 0.5 px below the node's outer stroke edge,
  // using the real Canvas block height reported by the placer.
  renderer.render(snapshot(1))
  const probe = renderer.getLabelPlacements()!.placements[0]
  const height = probe.bounds!.bottom - probe.bounds!.top
  const layoutCenter = { x: 0, y: 20 + 0.5 + height / 2 + 0.5 }
  renderer.render(snapshot(zoom, layoutCenter))
  const placement = renderer.getLabelPlacements()!.placements[0]
  const hit =
    placement.screenCenter === null
      ? null
      : renderer.pickLabel(placement.screenCenter)
  return {
    layoutCenter,
    status: placement.status,
    fallback: placement.fallback ?? null,
    worldCenter: placement.worldCenter,
    labelPick: hit?.label.id ?? null,
    svgHasLabel: renderer.exportSvg({ scope: 'graph' }).svg.includes('Gateway')
  }
}

declare global {
  interface Window {
    labelFallback: { run: typeof run }
  }
}
window.labelFallback = { run }
await document.fonts.ready
status.textContent = 'Ready'
