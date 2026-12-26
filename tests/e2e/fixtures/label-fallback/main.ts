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

/** First and last pixel row with ink, per drawing, for one plain label. */
async function labelRows(layoutCenter?: { x: number; y: number }) {
  const surface = document.body.appendChild(document.createElement('div'))
  const plain = new CanvasGraphRenderer({ pixelRatio: () => 1 })
  plain.mount(surface)
  plain.resize({ width: 300, height: 200 })
  const base = snapshot(1, layoutCenter)
  plain.render({
    ...base,
    nodes: base.nodes.map((node) => ({
      ...node,
      style: { ...node.style, fill: '#ffffff', stroke: '#ffffff' }
    })),
    labels: base.labels.map((label) => ({
      ...label,
      text: 'HEH',
      style: { ...label.style, fontSize: 20, fill: '#000000' }
    }))
  })
  const rows = (image: CanvasImageSource) => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 200
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 300, 200)
    const inked = Array.from({ length: 200 }, (_, y) => y).filter((y) =>
      Array.from({ length: 300 }, (_, x) => (y * 300 + x) * 4).some(
        (at) => data[at + 3]! > 128 && data[at]! < 100
      )
    )
    return [inked[0], inked.at(-1)]
  }
  const svg = new Image()
  svg.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(plain.exportSvg({ scope: 'viewport' }).svg)
  await svg.decode()
  const result = {
    canvas: rows(surface.querySelector('canvas')!),
    svg: rows(svg)
  }
  plain.destroy()
  surface.remove()
  return result
}

declare global {
  interface Window {
    labelFallback: { run: typeof run; labelRows: typeof labelRows }
  }
}
window.labelFallback = { run, labelRows }
await document.fonts.ready
status.textContent = 'Ready'
