import type { GraphId } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  createGraphPositionMemory,
  restoreSavedView,
  type GraphEnginePinsChangedEvent,
  type GraphPositionGroups,
  type SavedView
} from '@graphspotlight/engine'
import {
  attachGraphInput,
  type GraphInputHost
} from '@graphspotlight/interactions'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  type NodeBadge,
  type RenderThemeInput
} from '@graphspotlight/renderer'

// Invented stops of a walk through an old town.
const stops = ['Gate', 'Market', 'Fountain', 'Church', 'Bridge', 'Harbor']
const walk = stops.slice(1).map((target, index) => ({
  id: `${stops[index]} to ${target}`,
  source: stops[index]!,
  target
}))

/** Your own layout reads the pins and leaves those nodes where they are. */
const zigzag: GraphLayout = {
  name: 'zigzag',
  run(snapshot, context) {
    const fixed = new Map(
      context?.fixedNodes?.map(({ id, position }) => [id, position])
    )
    const positions = snapshot.nodes.map(({ id, key }, index) => ({
      key,
      id,
      position: fixed.get(id) ?? { x: index * 110, y: (index % 2) * 90 }
    }))
    const xs = positions.map(({ position }) => position.x)
    const ys = positions.map(({ position }) => position.y)
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
    const [width, height] = [maxX - minX, maxY - minY]
    return { positions, bounds: { minX, minY, maxX, maxY, width, height } }
  }
}

const marker: NodeBadge = { position: 'top-left', color: '#7c3aed', size: 18 }
const theme: RenderThemeInput = { pin: marker }

/** Pins and room for new nodes, for an app without React. */
export function mountWalk(
  container: HTMLElement,
  report: (pinned: readonly GraphId[], cause: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: { nodes: stops.map((id) => ({ id, label: id })), edges: walk },
    renderer,
    theme,
    layout: zigzag,
    pinnedNodeIds: ['Gate'],
    pinOnDrag: true,
    makeRoom: true,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })
  engine.mount(container)
  // The market is a box that people can open.
  let isOpen = false
  const sizeMarket = () =>
    engine.updateNodeMeasurements([
      { id: 'Market', width: isOpen ? 240 : 80, height: isOpen ? 170 : 32 }
    ])
  sizeMarket()
  void engine.runLayout({ fitToView: true })

  const host: GraphInputHost = engine
  const input = attachGraphInput(container, host, renderer)
  const show = (event: GraphEnginePinsChangedEvent) =>
    report(
      event.pinnedNodeIds,
      `${event.type} in version ${event.snapshotVersion} of the graph`
    )
  const stop = engine.onLifecycle('pins:changed', show)
  report(engine.getPinnedNodeIds(), 'from the options')
  // Read the marker from the theme, for example for a legend.
  const { pin } = engine.getTheme()

  const memory = createGraphPositionMemory()
  let saved: SavedView | undefined
  let cafes = 0

  return {
    markerColor: pin ? pin.color : undefined,
    toggle(id: GraphId) {
      if (engine.isNodePinned(id)) engine.unpinNodes([id])
      else engine.pinNodes([id])
    },
    clear: () => engine.setPinnedNodeIds([]),
    /** Off: people can drag a node without pinning it. */
    pinWhatPeopleDrag: (enabled: boolean) => engine.setPinOnDrag(enabled),
    /** Other nodes move aside while it is open, but not the pinned ones. */
    toggleMarket() {
      isOpen = !isOpen
      sizeMarket()
      return isOpen
    },
    /** Off: an open box covers its neighbors. */
    makeRoomForOpenBoxes: (enabled: boolean) => engine.setMakeRoom(enabled),
    /** Your own way to move a node counts like a drag. */
    moveUp(id: GraphId) {
      const place = engine.store.getNode(id)?.position
      if (!place) return
      engine.updateNodePosition(id, { x: place.x, y: place.y - 40 })
      host.nodesMoved?.([id])
    },
    save() {
      saved = captureSavedView(engine)
      return saved.pinnedNodeIds ?? []
    },
    restore() {
      if (saved) restoreSavedView(engine, saved)
    },
    arrange: () => engine.runLayout({ fitToView: true, animate: true }),
    /** Opens a café next to the market. Its neighbors move aside if they must. */
    addCafe() {
      const id = `Café ${++cafes}`
      const { nodes, edges } = engine.snapshot()
      const room: GraphPositionGroups = {
        makeRoom: true,
        fixedNodeIds: engine.getPinnedNodeIds()
      }
      memory.capture(engine.snapshot())
      engine.loadGraph(
        memory.prepare(
          {
            nodes: [
              ...nodes.map((node) => ({
                id: node.id,
                label: node.label ?? ''
              })),
              { id, label: id }
            ],
            edges: [
              ...edges.map(({ id, source, target }) => ({
                id,
                source,
                target
              })),
              { id: `to ${id}`, source: 'Market', target: id }
            ]
          },
          room
        )
      )
      // The new graph does not know the size yet.
      sizeMarket()
    },
    destroy() {
      stop()
      input()
      engine.destroy()
    }
  }
}
