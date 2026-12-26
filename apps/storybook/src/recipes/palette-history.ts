import {
  attachNodePalette,
  bindHistoryKeys,
  createEditHistory,
  nodeHalfExtent,
  type EditHistoryResult
} from '@graphspotlight/editing'
import { createGraphEngine } from '@graphspotlight/engine'
import { sameLabelHit } from '@graphspotlight/interactions/internal'
import {
  CanvasGraphRenderer,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

class PaletteRenderer extends CanvasGraphRenderer {
  latest?: RenderSnapshot
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.latest = snapshot
  }
}

export function mountPaletteHistory(
  host: HTMLElement,
  palette: HTMLElement,
  onReport: (value: unknown) => void
) {
  const renderer = new PaletteRenderer({
    labels: { mode: 'placement', minZoom: 0, pickable: true }
  })
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [{ id: 'gateway', label: 'Gateway', position: { x: -95, y: 0 } }],
      edges: []
    }
  })
  engine.mount(host)
  const history = createEditHistory(engine.store, { limit: 12 })
  function inspect(action: string, diagnostics?: unknown) {
    engine.render()
    const {
      canUndo,
      canRedo,
      undoLabel,
      redoLabel,
      undoCount,
      redoCount,
      recording
    } = history.getState()
    onReport({
      action,
      nodes: renderer.latest?.nodes.map((node) => {
        const { x, y, rectangular } = nodeHalfExtent(node)
        return {
          id: node.id,
          position: node.position,
          shape: node.style.shape,
          halfExtent: { x, y, rectangular }
        }
      }),
      history: {
        canUndo,
        canRedo,
        undoLabel,
        redoLabel,
        undoCount,
        redoCount,
        recording
      },
      diagnostics
    })
  }
  const stopPalette = attachNodePalette(palette, {
    container: host,
    engine,
    history,
    createNode: (key, { x, y }) => ({
      id: key,
      position: { x: Math.round(x / 25) * 25, y: Math.round(y / 25) * 25 },
      label: 'Monitoring relay'
    }),
    onAdd: (id) => inspect('added ' + String(id)),
    onCancel: (reason) => inspect('placement cancelled', { reason })
  })
  const inspectHistory = (
    direction: 'undo' | 'redo',
    result: EditHistoryResult
  ) =>
    inspect(
      direction,
      result.ok
        ? { label: result.label, committed: result.result.ok }
        : { reason: result.reason, message: result.message }
    )
  const stopKeys = bindHistoryKeys(host, history, (result, direction) =>
    inspectHistory(direction, result)
  )
  function pickGatewayLabel() {
    engine.render()
    const point = renderer
      .getLabelPlacements()
      ?.placements.find((label) => label.ownerId === 'gateway')?.screenCenter
    return point ? renderer.pickLabel(point)?.label : undefined
  }
  const compareLabels = () => {
    const first = pickGatewayLabel()
    if (!first) throw new Error('The gateway label is outside the graph.')
    const duplicate = pickGatewayLabel()
    const nextText = first.text === 'Gateway' ? 'Primary gateway' : 'Gateway'
    history.apply('Rename gateway', [
      { type: 'update-node-label', id: first.ownerId, label: nextText }
    ])
    const changed = pickGatewayLabel()
    inspect('compared label hits', {
      unchangedHit: sameLabelHit(first, duplicate),
      changedHit: sameLabelHit(first, changed),
      before: {
        id: first.id,
        ownerType: first.ownerType,
        ownerKey: first.ownerKey,
        text: first.text,
        position: first.position,
        bounds: first.bounds
      },
      after: changed && { id: changed.id, text: changed.text }
    })
  }
  inspect('ready')
  return {
    compareLabels,
    undo: () => inspectHistory('undo', history.undo()),
    redo: () => inspectHistory('redo', history.redo()),
    destroy() {
      stopKeys()
      stopPalette()
      history.dispose()
      engine.destroy()
    }
  }
}
