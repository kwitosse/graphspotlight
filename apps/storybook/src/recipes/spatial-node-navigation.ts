import { createGraphStore, type GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration,
  matchKeyboardShortcut
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type Direction = 'left' | 'right' | 'up' | 'down'
type Candidate = { id: GraphId; x: number; y: number; label?: string }
const axes = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1]
} as const

// Compare node centers in the requested 90-degree sector. IDs break geometric
// ties independently of source order. Edges and selection play no part.
export function nearestInDirection(
  origin: Candidate,
  candidates: readonly Candidate[],
  direction: Direction
) {
  const [x, y] = axes[direction]
  let best: Candidate | undefined
  let distance = Infinity
  let deviation = Infinity
  for (const candidate of candidates) {
    const dx = candidate.x - origin.x
    const dy = candidate.y - origin.y
    const forward = dx * x + dy * y
    const side = Math.abs(dx * y - dy * x)
    if (forward <= 0 || side > forward) continue
    const squared = dx * dx + dy * dy
    if (
      !best ||
      squared < distance ||
      (squared === distance &&
        (side < deviation ||
          (side === deviation && String(candidate.id) < String(best.id))))
    ) {
      best = candidate
      distance = squared
      deviation = side
    }
  }
  return best
}

const bindings = [
  { key: 'ArrowLeft', command: 'left' },
  { key: 'ArrowRight', command: 'right' },
  { key: 'ArrowUp', command: 'up' },
  { key: 'ArrowDown', command: 'down' },
  { key: ' ', command: 'select' },
  { key: 'Escape', command: 'exit' }
] as const

class NavigationCanvas extends CanvasGraphRenderer {
  latest?: RenderSnapshot
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.latest = snapshot
  }
}

const home = { x: 0, y: 0 }
const nodes = [
  { id: 'hub', label: 'Hub', position: home },
  { id: 'queue', label: 'Queue', position: { x: 85, y: 25 } },
  { id: 'cache', label: 'Cache', position: { x: 85, y: -25 } },
  { id: 'intake', label: 'Intake', position: { x: -95, y: 0 } },
  { id: 'index', label: 'Index', position: { x: 0, y: -80 } },
  { id: 'ledger', label: 'Ledger', position: { x: 0, y: 80 } }
]

export function mountSpatialNavigation(
  surface: HTMLElement,
  list: HTMLElement,
  opener: HTMLButtonElement,
  report: (active: boolean, message: string) => void
) {
  const store = createGraphStore({
    nodes,
    edges: [
      { id: 'receive', source: 'intake', target: 'hub' },
      { id: 'record', source: 'hub', target: 'ledger' }
    ]
  })
  const renderer = new NavigationCanvas()
  const engine = createGraphEngine({
    store,
    renderer,
    theme: { node: { radius: 15 } }
  })
  engine.mount(surface)
  engine.fitToView({ padding: 44 })
  const exploration = createGraphExploration(engine, {
    subscribe(refresh) {
      const stopSource = engine.onAny(refresh)
      const stopView = engine.onLifecycle('view:changed', refresh)
      return () => {
        stopSource()
        stopView()
      }
    }
  })
  const detach = attachGraphCompanion(list, exploration)
  let active = false

  function candidates(): Candidate[] {
    if (engine.getViewState().status !== 'current') return []
    // A key can arrive after layout changes but before the resize observer runs.
    const { clientWidth: width, clientHeight: height } = surface
    if (width <= 0 || height <= 0) return []
    const viewport = engine.getViewport()
    if (width !== viewport.width || height !== viewport.height) {
      engine.resize({ width, height })
    }
    engine.render()
    const snapshot = renderer.latest
    if (!snapshot) return []
    return snapshot.nodes.flatMap(({ id, label, position, style }) => {
      const { x, y } = worldToScreen(snapshot.viewport, position)
      if (
        !style.visible ||
        style.opacity <= 0 ||
        x < 0 ||
        y < 0 ||
        x >= snapshot.viewport.width ||
        y >= snapshot.viewport.height
      )
        return []
      // The camera translates and uniformly scales both axes. Ranking in world
      // coordinates preserves symmetric ties across zoom and device scales.
      return [{ id, label, ...position }]
    })
  }

  function currentFocus(visible: Candidate[]) {
    const { focusedNodeId } = engine.getInteractionState()
    return visible.find((node) => node.id === focusedNodeId)
  }

  function focus(node: Candidate) {
    exploration.focus({ type: 'node', nodeId: node.id })
  }

  function exit() {
    active = false
    report(false, '')
    opener.focus()
  }

  function keyDown(event: KeyboardEvent) {
    if (
      !active ||
      event.target !== surface ||
      surface.ownerDocument.activeElement !== surface
    )
      return
    const match = matchKeyboardShortcut(event, bindings)
    if (!match) return
    event.preventDefault()
    if (match.command === 'exit') return exit()
    const visible = candidates()
    const current = currentFocus(visible)
    if (!current) {
      if (visible[0]) focus(visible[0])
      report(true, visible.length ? '' : 'No visible nodes.')
      return
    }
    if (match.command === 'select') {
      if (!event.repeat)
        exploration.select({ type: 'node', nodeId: current.id })
      report(true, '')
      return
    }
    const next = nearestInDirection(
      current,
      visible,
      match.command as Direction
    )
    if (next) focus(next)
    report(
      true,
      next ? '' : `No node ${match.command} of ${current.label ?? current.id}.`
    )
  }
  surface.addEventListener('keydown', keyDown)
  return {
    start() {
      active = true
      const visible = candidates()
      const current = currentFocus(visible)
      if (!current && visible[0]) focus(visible[0])
      surface.focus()
      report(true, visible.length ? '' : 'No visible nodes.')
    },
    exit,
    hideCache(hidden: boolean) {
      engine.setViewFilters(
        hidden
          ? [
              {
                id: 'cache',
                kind: 'node-filter',
                predicate: (node) => node.id !== 'cache'
              }
            ]
          : []
      )
    },
    moveHub() {
      store.updateNodePosition('hub', { x: 115, y: 0 })
    },
    reset() {
      engine.setViewFilters([])
      store.updateNodePosition('hub', home)
      engine.setInteractionState({
        focusedNodeId: null,
        focusedEdgeId: null,
        selectedNodeIds: [],
        selectedEdgeIds: []
      })
      engine.fitToView({ padding: 44 })
      exploration.setQuery('')
      active = false
      report(false, '')
    },
    destroy() {
      surface.removeEventListener('keydown', keyDown)
      detach()
      exploration.destroy()
      engine.destroy()
    }
  }
}
