import { networkTheme, networkStates } from '../../../shared/quick-start.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  BUILT_IN_NODE_SHAPES,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  distanceToEdgePath,
  createCanvasImageCache,
  createCanvasImageVisual,
  createCanvasRingVisual,
  createCanvasIconVisual,
  createCanvasMeterVisual,
  withCanvasNodeBadge,
  type CanvasImageAsset,
  type CanvasNodeVisual,
  type CanvasVisualsOptions
} from '@graphspotlight/renderer'
import { observeDemoFit } from '../../../shared/demo-fit'
import { DemoShellRenderer, demoPaint } from '../../../shared/demo-shell.js'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const output = document.querySelector<HTMLOutputElement>('#picked')!
const renderer = new DemoShellRenderer({ labels: { mode: 'all', minZoom: 0 } })
const engine = createGraphEngine({
  graph: {
    nodes: BUILT_IN_NODE_SHAPES.map((shape, index) => ({
      id: shape,
      label: shape === 'rounded-rect' ? 'rounded rect' : shape,
      // Four shapes in the middle, three above and three below them.
      position:
        index < 4
          ? { x: (index - 1.5) * 110, y: 0 }
          : { x: (((index - 4) % 3) - 1) * 110, y: index < 7 ? -135 : 130 },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape,
          radius: 28
        },
        // These two differ from a circle only when they are wider than high.
        ...(shape === 'ellipse' || shape === 'pill'
          ? { size: { width: 76, height: 44 } }
          : {})
      }
    })),
    edges: [
      { id: 'line', source: 'circle', target: 'square', directed: true },
      {
        id: 'curve',
        source: 'square',
        target: 'diamond',
        directed: true,
        attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { shape: 'curve' } }
      },
      {
        id: 'forward',
        source: 'diamond',
        target: 'rounded-rect',
        directed: true
      },
      {
        id: 'reverse',
        source: 'rounded-rect',
        target: 'diamond',
        directed: true
      },
      ...BUILT_IN_NODE_SHAPES.slice(0, 4).map((shape) => ({
        id: `loop-${shape}`,
        source: shape,
        target: shape,
        directed: true
      }))
    ]
  },
  renderer,
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: {
    ...networkTheme,
    label: { ...networkTheme.label, fontSize: 13, maxWidth: 64, maxLines: 2 }
  },
  interactionStyles: networkStates
})
engine.mount(container)
const stopFit = observeDemoFit(container, engine, () => ({
  minX: -220,
  maxX: 220,
  minY: -244,
  maxY: 244
}))
const detachInput = attachGraphInput(container, engine, renderer, {
  policy: {
    selection: false,
    click: false,
    drag: false,
    hover: false,
    touchOwnership: 'page'
  }
})
renderer.addLayer({
  id: 'motion-status',
  type: 'canvas',
  coordinates: 'screen',
  draw(_context, { snapshot }) {
    const status = document.querySelector<HTMLOutputElement>('#motion-status')!
    status.value = snapshot.displayDetail?.moving
      ? `Moving: ${snapshot.displayDetail.nodeVisuals === 'all' ? 'full' : 'reduced'} detail`
      : 'Steady detail'
    status.dataset.state = JSON.stringify({
      detail: snapshot.displayDetail,
      version: engine.snapshot().version,
      center: snapshot.viewport.center,
      zoom: snapshot.viewport.zoom
    })
  }
})
const motionReleases = new Map<string, () => void>()
for (const id of ['motion-a', 'motion-b']) {
  document.querySelector(`#${id}`)!.addEventListener('click', () => {
    const release = motionReleases.get(id)
    if (release) {
      release()
      motionReleases.delete(id)
    } else motionReleases.set(id, engine.acquireMotion(id))
    document
      .querySelector(`#${id}`)!
      .setAttribute('aria-pressed', String(!release))
  })
}
document
  .querySelector('#auto-detail')!
  .addEventListener('click', () => engine.setDisplayDetail({ mode: 'auto' }))
document.querySelector('#important')!.addEventListener('click', () => {
  const current = engine.getInteractionState()
  engine.setInteractionState({
    ...current,
    focusedNodeId: current.focusedNodeId === 'circle' ? null : 'circle'
  })
})
let custom = false
let reduced = false
let badgeOffset = -18
const imageCache = createCanvasImageCache({
  maxEntries: 4,
  maxImagePixels: 262_144,
  maxTotalPixels: 1_048_576
})
let imageAsset: CanvasImageAsset | null = null
let imageVisual: CanvasNodeVisual | null = null
let stopImage = () => {}
const ring = createCanvasRingVisual({ radius: 26, innerRadius: 12 })
const icon = createCanvasIconVisual({ size: 24, icon: 'server' })
const meter = withCanvasNodeBadge(
  createCanvasMeterVisual({ width: 40, height: 12, value: () => 0.7 }),
  { x: 16, y: -12, radius: 6, text: '3' }
)
const visuals: CanvasVisualsOptions = {
  node(node) {
    if (node.id === 'circle') return ring
    if (node.id === 'rounded-rect') return meter
    if (node.id === 'diamond') return icon
    if (node.id === 'square') return imageVisual
    return null
  },
  edge(edge) {
    if (edge.id !== 'line') return null
    return {
      bounds({ geometry }) {
        if (geometry.kind !== 'line')
          throw new Error('Expected the example line path.')
        return {
          minX: Math.min(geometry.source.x, geometry.target.x) - 10,
          minY:
            Math.min(geometry.source.y, geometry.target.y) +
            Math.min(badgeOffset - 8, -10),
          maxX: Math.max(geometry.source.x, geometry.target.x) + 10,
          maxY: Math.max(geometry.source.y, geometry.target.y) + 10
        }
      },
      draw(context, { geometry }) {
        if (geometry.kind !== 'line') return
        context.beginPath()
        context.moveTo(geometry.source.x, geometry.source.y)
        context.lineTo(geometry.target.x, geometry.target.y)
        context.stroke()
        context.fillStyle = demoPaint('#be123c', '#ff9ab3')
        context.fillRect(
          geometry.label.x - 8,
          geometry.label.y + badgeOffset - 8,
          16,
          16
        )
      },
      hitTest(point, { geometry }) {
        return (
          distanceToEdgePath(point, geometry) <= 4 ||
          (Math.abs(point.x - geometry.label.x) <= 8 &&
            Math.abs(point.y - geometry.label.y - badgeOffset) <= 8)
        )
      }
    }
  }
}
document.querySelector('#custom')!.addEventListener('click', () => {
  custom = !custom
  renderer.setVisuals(custom ? visuals : {})
  document
    .querySelector('#custom')!
    .setAttribute('aria-pressed', String(custom))
})
document.querySelector('#detail')!.addEventListener('click', () => {
  reduced = !reduced
  engine.setDisplayDetail({ mode: reduced ? 'minimal' : 'off' })
  document
    .querySelector('#detail')!
    .setAttribute('aria-pressed', String(reduced))
})
document.querySelector('#move-badge')!.addEventListener('click', () => {
  badgeOffset = badgeOffset === -18 ? -45 : -18
  renderer.invalidateVisuals()
})
document.querySelector('#zoom')!.addEventListener('click', () => {
  engine.setViewport({ zoom: engine.getViewport().zoom === 1 ? 1.5 : 1 })
})
document.querySelector('#export')!.addEventListener('click', () => {
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = renderer.exportImage().dataUrl
  link.hidden = false
})
document.querySelector('#load-image')!.addEventListener('click', () => {
  stopImage()
  imageAsset?.dispose()
  imageAsset = null
  imageVisual = null
  const status = document.querySelector<HTMLOutputElement>('#image-status')!
  try {
    const url = document.querySelector<HTMLInputElement>('#image-url')!.value
    const asset = imageCache.acquire(url)
    imageAsset = asset
    imageVisual = createCanvasImageVisual(asset, {
      width: 48,
      height: 48,
      fit: 'cover'
    })
    const changed = () => {
      status.value = asset.getState().status
      renderer.invalidateVisuals()
    }
    stopImage = asset.subscribe(changed)
    custom = true
    document.querySelector('#custom')!.setAttribute('aria-pressed', 'true')
    renderer.setVisuals(visuals)
    changed()
  } catch (error) {
    status.value = `error: ${String(error)}`
    renderer.invalidateVisuals()
  }
})
document
  .querySelector('#cancel-image')!
  .addEventListener('click', () => imageAsset?.cancel())
document.querySelector('#retry-image')!.addEventListener('click', () => {
  try {
    imageAsset?.retry()
  } catch (error) {
    document.querySelector<HTMLOutputElement>('#image-status')!.value =
      String(error)
  }
})
window.addEventListener(
  'pagehide',
  () => {
    stopFit()
    detachInput()
    for (const release of motionReleases.values()) release()
    stopImage()
    imageCache.dispose()
    engine.destroy()
  },
  { once: true }
)
container.addEventListener('click', (event) => {
  const bounds = container.getBoundingClientRect()
  const picked = renderer.pick({
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  })
  output.textContent =
    picked?.type === 'node'
      ? `Node: ${String(picked.nodeId)}`
      : picked?.type === 'edge'
        ? `Edge: ${String(picked.edgeId)}`
        : 'Canvas'
})
