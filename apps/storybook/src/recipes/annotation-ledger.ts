import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphAnnotationEditor } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  createViewport,
  GRAPH_ANNOTATION_OFFSET_LIMIT,
  GRAPH_ANNOTATION_WORLD_LIMIT,
  GraphAnnotationPublicationError,
  parseGraphAnnotations,
  resolveGraphAnnotations,
  type GraphAnnotation,
  type GraphAnnotationAnchor,
  type GraphAnnotationProvenance,
  type GraphAnnotationView,
  type GraphAnnotationLimits,
  type GraphAnnotationMeasure,
  type GraphAnnotationStyle,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

class CanvasWithInspection extends CanvasGraphRenderer {
  latest?: RenderSnapshot
  timeMs?: number
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    this.latest = snapshot
    this.timeMs = frame?.timeMs
    super.render(snapshot, frame)
  }
}

export function mountAnnotationLedger(
  surface: HTMLElement,
  editor: HTMLElement,
  onReport: (report: unknown) => void
) {
  const limits: GraphAnnotationLimits = {
    maxAnnotations: 8,
    maxTextLength: 200,
    maxTotalTextLength: 600,
    maxDocumentLength: 4000
  }
  const registry = createGraphAnnotations(
    {
      version: 1,
      annotations: [
        {
          id: 'review',
          text: 'Investigate service traffic',
          anchor: { type: 'node', id: 'api' },
          screenOffset: { x: 0, y: -45 }
        },
        {
          id: 'ownership',
          text: 'Waiting for retiring service',
          anchor: { type: 'node', id: 'retired' }
        },
        {
          id: 'remote',
          text: 'Remote queue',
          anchor: { type: 'world', position: { x: 1200, y: 0 } }
        }
      ]
    },
    limits
  )
  const renderer = new CanvasWithInspection()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'api', position: { x: -70, y: 0 } },
        { id: 'billing', position: { x: 75, y: 0 } }
      ],
      edges: [{ id: 'billing-traffic', source: 'api', target: 'billing' }]
    },
    renderer,
    viewport: createViewport({ width: 420, height: 240 })
  })
  const measurement = surface.ownerDocument
    .createElement('canvas')
    .getContext('2d')
  if (!measurement) throw new Error('Canvas text metrics unavailable.')
  const measureText: GraphAnnotationMeasure = (text, style) => {
    measurement.font = `${style.fontSize}px ${style.fontFamily}`
    measurement.direction = style.direction ?? 'ltr'
    return measurement.measureText(text)
  }
  const style: GraphAnnotationStyle = {
    fontFamily: 'sans-serif',
    fontSize: 14,
    color: '#ffffff',
    backgroundColor: '#233551',
    maxWidth: 130,
    maxLines: 2,
    padding: 5,
    direction: 'ltr'
  }
  const context = () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot() satisfies GraphAnnotationView
  })
  const layer = createGraphAnnotationLayer({
    id: 'service-ledger',
    registry,
    sourceContext: context,
    measureText,
    style,
    leaders: true
  })
  engine.mount(surface)
  const handle = renderer.addLayer(layer)

  const paperOf = (note: GraphAnnotation) => {
    const { width, height } = layer.measure(note)
    return { width, height }
  }

  const inspect = (diagnostic?: unknown) => {
    engine.render()
    if (!renderer.latest) return
    const state = registry.getState()
    const input = context()
    const result = resolveGraphAnnotations(
      renderer.latest,
      input,
      state,
      measureText,
      style
    )
    const view: GraphAnnotationView = input.view
    const origin = ({
      kind,
      visibleKey,
      sourceNodeKeys,
      sourceEdgeKeys
    }: GraphAnnotationProvenance) => ({
      kind,
      visibleKey,
      sourceNodeKeys,
      sourceEdgeKeys
    })
    onReport({
      ownerView: { version: view.sourceVersion, name: view.view?.id },
      provenance: {
        nodes: view.provenance.nodes.map(origin),
        edges: view.provenance.edges.map(origin)
      },
      timeMs: renderer.timeMs,
      revision: result.revision,
      sourceVersion: result.sourceVersion,
      view: result.view,
      center: result.viewport.center,
      notes: result.annotations.map(
        ({
          annotation,
          status,
          center,
          anchor,
          anchorExtent,
          isBadge,
          textLayout
        }) => ({
          id: annotation.id,
          text: annotation.text,
          owner: annotation.anchor,
          offset: annotation.screenOffset,
          status,
          center,
          anchor,
          ownerSize: anchorExtent,
          isBadge,
          paper: paperOf(annotation),
          layout: textLayout && {
            lines: textLayout.lines.map(({ text, width, x, baseline }) => ({
              text,
              width,
              x,
              baseline
            })),
            fullText: textLayout.fullText,
            height: textLayout.height,
            width: textLayout.width,
            direction: textLayout.direction,
            truncated: textLayout.truncated,
            anchorOffset: textLayout.nodeAnchorOffset
          }
        })
      ),
      diagnostic
    })
  }
  const stopEditor = attachGraphAnnotationEditor(editor, registry, {
    label: 'Incident annotation editor',
    onNavigate(note) {
      layer.setCurrent(note.id)
      const anchor: GraphAnnotationAnchor = note.anchor
      if (anchor.type === 'world')
        engine.setViewport({ center: anchor.position })
      if (anchor.type === 'node') {
        const node = engine.store.getNode(anchor.id)
        if (node?.position) engine.setViewport({ center: node.position })
      }
      inspect({ selected: note.id })
    }
  })
  const stopInspection = registry.subscribe(() => inspect())
  inspect()
  let active = true
  void surface.ownerDocument.fonts.ready.then(() => {
    if (active) layer.invalidateMeasurements()
  })

  const roundTrip = () => {
    const parsed = parseGraphAnnotations(
      JSON.stringify(registry.capture()),
      limits
    )
    const state = registry.replace(parsed.annotations)
    inspect({
      savedSchema: parsed.version,
      notesRestored: state.annotations.length,
      restoredRevision: state.revision
    })
  }

  const showOnly = (type: GraphAnnotationAnchor['type']) => {
    layer.setFilter(({ anchor }) => anchor.type === type)
    // The resolution is the one of the last picture.
    engine.render()
    inspect({
      drawn: layer
        .getResolution()
        ?.annotations.map(({ annotation: { id } }) => id)
    })
  }

  const rejectLimit = (limit: 'world' | 'offset') => {
    const original = registry.getState()
    const annotation: GraphAnnotation =
      limit === 'world'
        ? {
            id: 'invalid',
            text: 'Outside world limit',
            anchor: {
              type: 'world',
              position: { x: GRAPH_ANNOTATION_WORLD_LIMIT + 1, y: 0 }
            }
          }
        : {
            id: 'invalid',
            text: 'Outside offset limit',
            anchor: { type: 'edge', id: 'billing-traffic' },
            screenOffset: { x: GRAPH_ANNOTATION_OFFSET_LIMIT + 1, y: 0 }
          }
    try {
      registry.upsert(annotation)
    } catch (error) {
      inspect({
        limit,
        ceiling:
          limit === 'world'
            ? GRAPH_ANNOTATION_WORLD_LIMIT
            : GRAPH_ANNOTATION_OFFSET_LIMIT,
        retainedRevision: original === registry.getState(),
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  const failObserver = () => {
    const unsubscribe = registry.subscribe(() => {
      throw new Error('Downstream digest failed')
    })
    try {
      registry.upsert({
        id: 'digest',
        text: 'Traffic snapshot saved',
        anchor: { type: 'edge', id: 'billing-traffic' }
      })
    } catch (error) {
      if (!(error instanceof GraphAnnotationPublicationError)) throw error
      const record = structuredClone({
        revision: error.committedRevision,
        failures: error.errors.map((failure: unknown) =>
          failure instanceof Error ? failure.message : String(failure)
        )
      })
      const received = new GraphAnnotationPublicationError(
        record.revision,
        record.failures
      )
      inspect({
        committedRevision: received.committedRevision,
        failures: received.errors,
        committedDespiteObserverFailure:
          registry.getState().revision === received.committedRevision
      })
    } finally {
      unsubscribe()
    }
  }

  return {
    showOnly,
    roundTrip,
    rejectLimit,
    failObserver,
    removeRetired() {
      const removed = registry.remove('ownership')
      inspect({
        deleted: 'ownership',
        removed,
        retained: registry.getState().annotations.length
      })
    },
    dispose() {
      active = false
      stopInspection()
      stopEditor()
      handle.dispose()
      engine.destroy()
    }
  }
}
