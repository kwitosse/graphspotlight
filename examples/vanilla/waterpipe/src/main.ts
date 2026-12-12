import { addServiceMarks } from '../../../shared/quick-start.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { paletteSwaps, swapPaint } from '../../../shared/paint-swap.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createEdgeOverlayLayer,
  createWaterpipeEdgeVisual,
  createViewport,
  resolveEdgeGeometries,
  type EdgePathGeometry,
  type ScreenPoint
} from '@graphspotlight/renderer'
import { createLinkDetails } from './details.js'
import {
  pipePalette,
  utilizationFraction,
  waterpipe,
  type LinkData
} from './waterpipe.js'
import './style.css'

const links = [
  {
    id: 'wan',
    name: 'WAN → Core',
    source: 'wan',
    target: 'core',
    utilization: 0
  },
  {
    id: 'primary',
    name: 'Core → Access · Primary',
    source: 'core',
    target: 'access',
    utilization: 72
  },
  {
    id: 'secondary',
    name: 'Core → Access · Secondary',
    source: 'core',
    target: 'access',
    utilization: 100
  },
  {
    id: 'loopback',
    name: 'Core loopback',
    source: 'core',
    target: 'core',
    utilization: 40
  }
]

const host = document.querySelector<HTMLDivElement>('#graph')!
const colors = pipePalette.light
const nightPaint = paletteSwaps(colors, pipePalette.dark)
// Keep the standard demo styling and offer the SDK's world-width recipe separately.
const worldWidths =
  new URLSearchParams(location.search).get('width-unit') === 'world'
const edgeVisual = worldWidths
  ? createWaterpipeEdgeVisual<unknown, LinkData>({
      utilization: 'utilization',
      widthUnit: 'world'
    })
  : (edge: { data?: LinkData }) => (edge.data === undefined ? null : waterpipe)
const renderer = new DemoShellRenderer<unknown, LinkData>(
  {
    labels: { mode: 'all', nodeGap: 8 },
    visuals: { edge: edgeVisual }
  },
  (snapshot) => swapPaint(snapshot, nightPaint)
)
addServiceMarks(renderer)
const engine = createGraphEngine({
  renderer,
  graph: {
    nodes: [
      { id: 'wan', label: 'WAN', position: { x: -235, y: 22 } },
      { id: 'core', label: 'Core', position: { x: -10, y: 22 } },
      { id: 'access', label: 'Access', position: { x: 235, y: 22 } }
    ],
    edges: links.map(({ id, source, target, utilization }) => ({
      id,
      source,
      target,
      directed: true,
      data: { utilization }
    }))
  },
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight
  }),
  theme: {
    backgroundColor: colors.background,
    node: {
      radius: 22,
      fill: colors.device,
      stroke: colors.deviceOutline,
      strokeWidth: 2
    },
    edge: { stroke: colors.pipe, arrow: { end: true, size: 10 } },
    label: { fontSize: 14, fontWeight: '600', fill: colors.text }
  },
  interactionStyles: {
    hover: { edge: { stroke: colors.hover } },
    selection: { edge: { stroke: colors.selected } }
  }
})

renderer.addLayer({
  id: 'utilization-badges',
  type: 'html',
  coordinates: 'screen',
  input: 'pass-through',
  mount(root) {
    root.classList.add('badges')
    root.setAttribute('aria-hidden', 'true')
    for (const link of links) {
      const badge = document.createElement('span')
      badge.dataset.edge = link.id
      root.append(badge)
    }
  },
  update(root, { snapshot }) {
    const geometries = resolveEdgeGeometries(snapshot)
    for (const badge of Array.from(
      root.querySelectorAll<HTMLElement>('[data-edge]')
    )) {
      const edge = snapshot.edges.find((item) => item.id === badge.dataset.edge)
      const label = edge && geometries.get(edge.key)?.label
      badge.hidden = !label || !edge?.style.visible
      if (!label || !edge) continue
      badge.style.left = `${label.x}px`
      const lane = edge.id === 'primary' ? 8 : edge.id === 'secondary' ? -8 : 0
      badge.style.top = `${label.y + lane}px`
      badge.toggleAttribute(
        'data-selected',
        snapshot.interaction.selectedEdgeIds.includes(edge.id)
      )
      badge.textContent = `${Math.round(utilizationFraction(edge.data) * 100)}%`
    }
  }
})

const selection = document.querySelector<HTMLSelectElement>('#link')!
const slider = document.querySelector<HTMLInputElement>('#utilization')!
const value = document.querySelector<HTMLOutputElement>('#value')!
const showBackup = document.querySelector<HTMLInputElement>('#show-backup')!
for (const { id, name } of links) selection.add(new Option(name, id))

const details = createLinkDetails({
  dialog: document.querySelector<HTMLDialogElement>('#link-details')!,
  // The link list stays reachable when the pipe is filtered or removed.
  fallback: selection,
  describe(id) {
    const link = links.find((item) => item.id === id)
    const edge = engine.store
      .snapshot()
      .edges.find((item) => String(item.id) === id)
    if (!link || !edge) return undefined
    return {
      id,
      name: link.name,
      route: `${link.source} → ${link.target}`,
      utilization: `${Math.round(utilizationFraction(edge.data) * 100)}%`,
      visible: engine.viewSnapshot().edges.some((item) => item.id === id)
    }
  }
})

// Exactly one action, on the selected pipe. The exclusive overlay layer owns
// pointer and keyboard input, so pressing it never reaches the Canvas pick.
renderer.addLayer(
  createEdgeOverlayLayer<unknown, LinkData>({
    id: 'link-action',
    overlay: {
      kind: 'html',
      anchor: 0.3,
      mount(host, { edge, signal, geometry, anchor }) {
        host.classList.add('link-action')
        const button = host.ownerDocument.createElement('button')
        button.type = 'button'
        button.dataset.edge = String(edge.id)
        button.textContent = 'Details'
        const name = links.find((link) => link.id === edge.id)?.name
        button.setAttribute('aria-label', `Open link details: ${name}`)
        button.addEventListener(
          'click',
          () => details.open(String(edge.id), button),
          { signal }
        )
        host.append(button)
        // Move the whole host, not only the button: the host is the input
        // target, so it must not stay behind on the pipe it is attached to.
        host.style.translate = besidePipe(geometry, anchor)
        return {
          update: (next) => {
            host.style.translate = besidePipe(next.geometry, next.anchor)
          }
        }
      }
    },
    override: (edge, snapshot) =>
      snapshot.interaction.selectedEdgeIds[0] === edge.id ? undefined : null,
    focusFallback: () => selection
  })
)

/** Offset the action to the outer side of a curve so parallel pipes stay clear. */
function besidePipe(geometry: EdgePathGeometry, anchor: ScreenPoint): string {
  // Leave the percentage badge and its pointer target clear even on short pipes.
  const distance = geometry.kind === 'loop' ? 24 : 44
  let dx: number
  let dy: number
  if (geometry.kind === 'loop') {
    dx = anchor.x - geometry.center.x
    dy = anchor.y - geometry.center.y
  } else {
    // Normal of the source→target chord, turned towards the bulge.
    const chordX = geometry.target.x - geometry.source.x
    const chordY = geometry.target.y - geometry.source.y
    dx = -chordY
    dy = chordX
    const side =
      (anchor.x - geometry.source.x) * dx + (anchor.y - geometry.source.y) * dy
    if (side < 0 || (side === 0 && dy > 0)) [dx, dy] = [-dx, -dy]
  }
  const length = Math.hypot(dx, dy) || 1
  return `${Math.round((dx / length) * distance)}px ${Math.round((dy / length) * distance)}px`
}

function selectLink(id: string): void {
  const data = engine.store
    .snapshot()
    .edges.find((edge) => edge.id === id)?.data
  if (!data) return
  selection.value = id
  slider.value = String(data.utilization)
  value.value = `${slider.value}%`
  engine.setInteractionState({ selectedEdgeIds: [id] })
}

document
  .querySelector('#open-details')!
  .addEventListener('click', (event) =>
    details.open(selection.value, event.currentTarget as HTMLElement)
  )
showBackup.addEventListener('change', () => {
  engine.setViewFilters(
    showBackup.checked
      ? []
      : [
          {
            id: 'hide-backup',
            kind: 'edge-filter',
            predicate: (edge) => edge.id !== 'secondary'
          }
        ]
  )
})

selection.addEventListener('change', () => selectLink(selection.value))
slider.addEventListener('input', () => {
  engine.store.updateEdgeData(selection.value, {
    utilization: slider.valueAsNumber
  })
  value.value = `${slider.value}%`
})

engine.mount(host)
let edgePicks = 0
const detach = attachGraphInput(host, engine, renderer, {
  onClick: (pick) => {
    if (pick?.type !== 'edge') return
    edgePicks += 1
    selectLink(String(pick.edgeId))
  }
})
function fit() {
  const nodes = engine.snapshot().nodes
  const positions = nodes.flatMap((node) =>
    node.position ? [node.position] : []
  )
  if (positions.length === 0) return
  engine.zoomToRectangle(
    {
      minX: Math.min(...positions.map(({ x }) => x)) - 20,
      maxX: Math.max(...positions.map(({ x }) => x)) + 20,
      minY: Math.min(...positions.map(({ y }) => y)) - 97,
      maxY: Math.max(...positions.map(({ y }) => y)) + 38
    },
    { padding: 28 }
  )
}
function zoomBy(factor: number) {
  engine.setViewport({ zoom: engine.getViewport().zoom * factor })
}
document.querySelector('#fit')!.addEventListener('click', fit)
document
  .querySelector('#zoom-out')!
  .addEventListener('click', () => zoomBy(0.8))
document
  .querySelector('#zoom-in')!
  .addEventListener('click', () => zoomBy(1.25))
fit()
selectLink('primary')
Object.assign(window, {
  waterpipeDemo: {
    edgePicks: () => edgePicks,
    viewport: () => engine.getViewport(),
    removeLink: (id: string) => engine.store.removeEdge(id),
    moveNode: (id: string, x: number, y: number) =>
      engine.store.updateNodePosition(id, { x, y })
  }
})
let previousWidth = host.clientWidth
const resize = new ResizeObserver(() => {
  const width = host.clientWidth
  engine.resize({ width, height: host.clientHeight })
  if (width !== previousWidth && width > 56) fit()
  previousWidth = width
})
resize.observe(host)

document.querySelector('#export')!.addEventListener('click', () => {
  const link = document.createElement('a')
  link.download = 'waterpipe.png'
  link.href = renderer.exportImage({ type: 'image/png' }).dataUrl
  link.click()
})
function releaseOnExit(event: PageTransitionEvent) {
  if (event.persisted) return
  window.removeEventListener('pagehide', releaseOnExit)
  resize.disconnect()
  details.close()
  detach()
  engine.destroy()
}
window.addEventListener('pagehide', releaseOnExit)
