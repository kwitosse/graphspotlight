import { reconcileGraph } from '@graphspotlight/core'
import type { RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createLayoutUpdateController
} from '@graphspotlight/engine'
import type { AdditionalLabel } from '@graphspotlight/engine'
import { createForceLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createAtlasTheme
} from '@graphspotlight/renderer'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import '../../../examples/shared/product.css'
import './style.css'

type Call = readonly [source: string, target: string]
type Point = { readonly x: number; readonly y: number }
type Positions = ReadonlyMap<string, Point>
type Kind = 'full' | 'local'
type Side = 'above' | 'below' | 'left' | 'right' | 'right-above' | 'right-below'

const calls: readonly Call[] = [
  ['Web', 'Gateway'],
  ['Mobile', 'Gateway'],
  ['Gateway', 'Auth'],
  ['Gateway', 'Orders'],
  ['Gateway', 'Catalog'],
  ['Gateway', 'Search'],
  ['Orders', 'Inventory'],
  ['Orders', 'Payments'],
  ['Orders', 'Notify'],
  ['Orders', 'Orders DB'],
  ['Inventory', 'Stock DB'],
  ['Catalog', 'Search']
]
const added: readonly Call[] = [
  ['Payments', 'Fraud'],
  ['Payments', 'Ledger']
]
const edgeBeingRead = 'Orders->Payments'
const nodeRadius = 11
// The side of its node on which each name stays clear of the edges.
const labelSides: Readonly<Record<string, Side>> = {
  Web: 'left',
  Mobile: 'above',
  Gateway: 'right',
  Auth: 'above',
  Orders: 'right-above',
  Catalog: 'above',
  Search: 'below',
  Inventory: 'below',
  Payments: 'right-below',
  Notify: 'below',
  'Orders DB': 'above',
  'Stock DB': 'above',
  Fraud: 'right',
  Ledger: 'right'
}
const layout = createForceLayout({ spacing: 'labels' })
const root = document.documentElement

const css = (name: string) =>
  getComputedStyle(root).getPropertyValue(name).trim()

function toGraph(list: readonly Call[]): RawGraph {
  const newNames = new Set(added.map(([, target]) => target))
  const newColors = {
    fill: css('--demo-new'),
    stroke: css('--demo-new-stroke')
  }
  return {
    nodes: [...new Set(list.flat())].map((id) => ({
      id,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: newNames.has(id) ? newColors : {}
      }
    })),
    edges: list.map(([source, target]) => ({
      id: `${source}->${target}`,
      source,
      target
    }))
  }
}

/** Names as labels with pixel offsets from their default place, below the node. */
function nameLabels(zoom: number, kind: Kind): AdditionalLabel[] {
  const radius = nodeRadius * zoom
  const small = zoom < 1
  const fontSize = small ? 12 : 13
  const gap = small ? 6 : 9
  return Object.entries(labelSides).map(([name, usual]) => {
    const side = kind === 'full' && name === 'Fraud' ? 'below' : usual
    const beside = radius + gap + name.length * fontSize * 0.29
    const level = -radius - 11
    const offsets: Record<Side, Point> = {
      above: { x: 0, y: 2 * level - 2 },
      below: { x: 0, y: 0 },
      left: { x: -beside, y: level },
      right: { x: beside, y: level + 2 },
      'right-above': { x: beside, y: level - 7 },
      'right-below': { x: beside - radius - 2, y: 2 }
    }
    return {
      id: `name:${name}`,
      ownerType: 'node',
      ownerId: name,
      text: name,
      style: { fontSize },
      screenOffset: offsets[side]
    }
  })
}

function createPanel(kind: Kind) {
  const container = document.querySelector<HTMLElement>(`#${kind}`)!
  const status = document.querySelector<HTMLElement>(`#${kind}-status`)!
  const renderer = new CanvasGraphRenderer({
    labels: { mode: 'all', nodeGap: 4, haloWidth: 3 }
  })
  const atlas = createAtlasTheme(colorMode(root))
  const engine = createGraphEngine({
    graph: toGraph(calls),
    layout,
    renderer,
    theme: {
      ...atlas.theme,
      node: { ...atlas.theme.node, radius: nodeRadius },
      label: { ...atlas.theme.label, backgroundFill: 'transparent' }
    },
    interactionStyles: atlas.interactionStyles
  })
  const positions = (): Positions =>
    new Map(
      engine.store
        .snapshot()
        .nodes.flatMap((node) =>
          node.position ? [[String(node.id), node.position] as const] : []
        )
    )
  let before: Positions = new Map()
  let destroyed = false

  // Mark where a moved service used to be, and how far it went.
  renderer.addLayer({
    id: 'old-positions',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    draw(context, { snapshot, viewport }) {
      context.strokeStyle = css('--demo-ghost')
      context.lineWidth = 1.5 / viewport.zoom
      for (const node of snapshot.nodes) {
        const old = before.get(String(node.id))
        if (!old) continue
        const dx = node.position.x - old.x
        const dy = node.position.y - old.y
        const distance = Math.hypot(dx, dy)
        if (distance === 0) continue
        context.setLineDash([4 / viewport.zoom, 3 / viewport.zoom])
        context.beginPath()
        context.arc(old.x, old.y, node.radius, 0, Math.PI * 2)
        context.stroke()
        if (distance <= node.radius) continue
        context.setLineDash([])
        context.beginPath()
        context.moveTo(
          old.x + (dx / distance) * node.radius,
          old.y + (dy / distance) * node.radius
        )
        context.lineTo(node.position.x, node.position.y)
        context.stroke()
      }
    }
  })

  // One camera for both panels, taken from the old positions. The margins leave
  // room for labels (pixels) and for this update (graph units), so that the
  // camera can stay where it is.
  function frame(): void {
    const { width, height } = engine.getViewport()
    const points = [...before.values()]
    if (points.length === 0 || width === 0 || height === 0) return
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const left = Math.min(...xs)
    const right = Math.max(...xs)
    const top = Math.min(...ys)
    const bottom = Math.max(...ys)
    const zoom = Math.min(
      (width - 64) / (right - left + 90),
      (height - 60) / (bottom - top + 30)
    )
    engine.setViewport({
      center: { x: (left + right) / 2, y: (top + bottom) / 2 },
      zoom
    })
    engine.setAdditionalLabels(nameLabels(zoom, kind))
  }

  function report(): void {
    const now = positions()
    const moves = [...before].map(([id, old]) => {
      const current = now.get(id)!
      return Math.hypot(current.x - old.x, current.y - old.y)
    })
    const moved = moves.filter((distance) => distance > 0).length
    const updated = now.size > before.size
    status.textContent = updated
      ? `${moved} of ${before.size} nodes moved` +
        (moved > 0 ? `, up to ${Math.max(...moves).toFixed(0)} units` : '')
      : `${before.size} services, before the update`
    container.setAttribute(
      'aria-label',
      `Service map with ${now.size} services. ${status.textContent}.`
    )
  }

  async function start(): Promise<void> {
    engine.mount(container)
    engine.onLifecycle('render:after', ({ reasons }) => {
      if (reasons.includes('resize')) frame()
    })
    await engine.runLayout()
    if (destroyed) return
    before = positions()
    engine.setInteractionState({ selectedEdgeIds: [edgeBeingRead] })
    frame()
    report()
  }

  async function update(animate: boolean): Promise<void> {
    const after = toGraph([...calls, ...added])
    if (kind === 'full') {
      reconcileGraph(engine.store, after)
      const result = await layout.run(engine.viewSnapshot())
      if (destroyed) return
      const move = async (durationMs: number) => {
        const animation = engine.animateLayoutResult(result, {
          durationMs,
          // New services start at Payments instead of jumping in.
          fromPositions: result.positions
            .filter(({ id }) => !before.has(String(id)))
            .map((entry) => ({ ...entry, position: before.get('Payments')! }))
        })
        return (await animation.finished).status
      }
      let outcome = await move(animate ? 900 : 0)
      // A resize stops the motion. Apply the rest once the size has settled.
      while (!destroyed && outcome === 'cancelled') {
        await new Promise(requestAnimationFrame)
        if (!destroyed) outcome = await move(0)
      }
    } else {
      const updates = createLayoutUpdateController(engine, { mode: 'manual' })
      const { addedNodeIds } = reconcileGraph(engine.store, after)
      await updates.request({
        addedNodeIds,
        anchorNodeId: 'Payments',
        kind: 'local'
      }).finished
      updates.dispose()
    }
    if (!destroyed) report()
  }

  function destroy(): void {
    destroyed = true
    engine.destroy()
  }

  return { start, update, destroy }
}

const add = document.querySelector<HTMLButtonElement>('#add')!
const reset = document.querySelector<HTMLButtonElement>('#reset')!
let panels: ReturnType<typeof createPanel>[] = []
let updated = false
let run = 0

/** Swap which button is usable, and keep keyboard focus on a usable one. */
function setButtons(canAdd: boolean): void {
  const hadFocus = document.activeElement === (canAdd ? reset : add)
  add.disabled = !canAdd
  reset.disabled = canAdd
  if (hadFocus) (canAdd ? add : reset).focus()
}

/** Rebuild both graphs. A color change repeats a finished update at once. */
async function rebuild(): Promise<void> {
  const current = ++run
  for (const panel of panels) panel.destroy()
  const next = [createPanel('full'), createPanel('local')]
  panels = next
  await Promise.all(next.map((panel) => panel.start()))
  if (current !== run) return
  if (updated) await Promise.all(next.map((panel) => panel.update(false)))
  if (current === run) setButtons(!updated)
}

add.addEventListener('click', () => {
  updated = true
  setButtons(false)
  void Promise.all(panels.map((panel) => panel.update(true)))
})
reset.addEventListener('click', () => {
  updated = false
  void rebuild()
})
watchColorMode(root, () => void rebuild())
void rebuild()
