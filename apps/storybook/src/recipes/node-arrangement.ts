import {
  bindHistoryKeys,
  commitNodeArrangement,
  createEditHistory,
  planNodeArrangement,
  type NodeArrangementFailure,
  type NodeArrangementPlan,
  type NodeArrangementRequest
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export const arrangementNodes = [
  { id: 'ingress', label: 'Ingress', x: -150, y: -50, width: 60, height: 34 },
  { id: 'api', label: 'API', x: -70, y: 8, width: 40, height: 30 },
  { id: 'cache', label: 'Cache', x: 60, y: -50, width: 80, height: 52 },
  { id: 'store', label: 'Store', x: 170, y: 56, width: 40, height: 36 }
]

export function mountNodeArrangement(
  surface: HTMLElement,
  keyboardScope: HTMLElement,
  report: (value: { message: string; state: unknown }) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: arrangementNodes.map(({ id, label, x, y }) => ({
        id,
        label,
        position: { x, y }
      })),
      edges: []
    }
  })
  engine.mount(surface)
  engine.updateNodeMeasurements(
    arrangementNodes.map(({ id, width, height }) => ({ id, width, height }))
  )

  const history = createEditHistory(engine.store)
  let guide: NodeArrangementPlan['guide'] | undefined
  let selected = arrangementNodes.map(({ id }) => id)
  engine.setInteractionState({ selectedNodeIds: selected })
  engine.setViewport({ zoom: 0.72 })

  // The layer converts the world guide to screen coordinates only during paint.
  const layer = renderer.addLayer({
    id: 'alignment-guide',
    type: 'canvas',
    order: 'overlay',
    coordinates: 'screen',
    draw(context, { viewport, worldToScreen }) {
      if (guide?.kind !== 'align') return
      const vertical = guide.axis === 'x'
      const point = worldToScreen(
        vertical ? { x: guide.coordinate, y: 0 } : { x: 0, y: guide.coordinate }
      )
      context.strokeStyle = '#c25316'
      context.lineWidth = 2
      context.setLineDash([6, 4])
      context.beginPath()
      if (vertical) {
        context.moveTo(point.x, 0)
        context.lineTo(point.x, viewport.height)
      } else {
        context.moveTo(0, point.y)
        context.lineTo(viewport.width, point.y)
      }
      context.stroke()
    }
  })

  function show(message: string) {
    engine.invalidateRender()
    report({
      message,
      state: {
        nodes: engine.store
          .getNodes()
          .map(({ id, position }) => ({ id, position })),
        zoom: engine.getViewport().zoom,
        guide,
        undoCount: history.getState().undoCount
      }
    })
  }

  function failure(result: NodeArrangementFailure) {
    return result.message
  }

  const unbind = bindHistoryKeys(keyboardScope, history, (result) => {
    guide = undefined
    show(result.ok ? result.label : result.message)
  })
  show('Select nodes and choose an arrangement.')

  return {
    setSelected(ids: string[]) {
      selected = ids
      engine.setInteractionState({ selectedNodeIds: selected })
      guide = undefined
      show(`${ids.length} nodes selected.`)
    },
    run(axis: NodeArrangementRequest['axis'], alignment?: 'start' | 'center') {
      const selection = { axis, nodeIds: selected, fixedNodeIds: ['cache'] }
      const request: NodeArrangementRequest = alignment
        ? { ...selection, kind: 'align', align: alignment, anchorId: 'ingress' }
        : { ...selection, kind: 'distribute' }
      const planned = planNodeArrangement(engine, request)
      guide = undefined
      if (!planned.ok) return show(failure(planned))

      const result = history.commitNodeArrangement(planned.plan)
      if (!result.ok) return show(failure(result))
      guide = planned.plan.guide
      const moved = planned.plan.operations.length
      show(
        moved
          ? `Moved ${moved} ${moved === 1 ? 'node' : 'nodes'}.`
          : 'Already arranged.'
      )
    },
    undo() {
      guide = undefined
      const result = history.undo()
      show(result.ok ? result.label : result.message)
    },
    redo() {
      guide = undefined
      const result = history.redo()
      show(result.ok ? result.label : result.message)
    },
    zoom() {
      const zoom = engine.getViewport().zoom === 0.72 ? 1.15 : 0.72
      engine.setViewport({ zoom })
      show(`Zoom is ${Math.round(zoom * 100)}%.`)
    },
    tryStalePlan() {
      const planned = planNodeArrangement(engine, {
        kind: 'align',
        align: 'start',
        axis: 'y',
        anchorId: 'ingress',
        nodeIds: selected,
        fixedNodeIds: ['cache']
      })
      if (!planned.ok) return show(failure(planned))
      // A different editor saves a move while this plan is held for review.
      const current = engine.store.getNode('api')!.position!
      engine.store.updateNodePosition('api', { ...current, y: current.y + 6 })
      // Hosts without history can use the same guarded, atomic commit.
      const result = commitNodeArrangement(engine.store, planned.plan)
      guide = undefined
      show(result.ok ? 'Plan applied.' : failure(result))
    },
    destroy() {
      unbind()
      layer.dispose()
      history.dispose()
      engine.destroy()
    }
  }
}
