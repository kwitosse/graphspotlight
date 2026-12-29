import {
  createGraphEngine,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import {
  createViewport,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  WebGLGraphRenderer,
  detectUnsupportedFeatures,
  type WebGLFallbackReason,
  type WebGLUnsupportedFeature
} from '@graphspotlight/renderer-webgl'

export type RendererAction =
  'draw' | 'select' | 'dash' | 'fallback' | 'resize' | 'export' | 'detach'

type FeatureSupport = 'Native' | 'Defined fallback' | 'Not offered'

export const rendererFeatureMatrix: readonly (readonly [
  feature: string,
  canvas: FeatureSupport,
  webgl: FeatureSupport,
  path: string
])[] = [
  [
    'Own node drawings, edge patterns and ready-made edge styles',
    'Native',
    'Native',
    'WebGL paints each different look once into a texture. Other edge drawings and moving nodes need Canvas for the entire frame.'
  ],
  [
    'Static labels',
    'Native',
    'Defined fallback',
    'Canvas 2D text overlay on WebGL frames, including static paint alpha.'
  ],
  [
    'Time-based label fading',
    'Not offered',
    'Not offered',
    'Label visibility and paint alpha can change without interpolation.'
  ],
  [
    'Node and edge selection styles',
    'Native',
    'Native',
    'The snapshot supplies resolved styles, dashes included.'
  ],
  [
    'Native color transitions',
    'Native',
    'Not offered',
    'Canvas opt-in for node fill, node stroke and edge stroke. Canvas export captures a paint sample.'
  ],
  [
    'Dashed edges',
    'Native',
    'Native',
    'WebGL repeats one piece of the dashes. Canvas paints the entire frame with worldEdgeStroke, and until the code for dashes has loaded.'
  ],
  [
    'Picking',
    'Native',
    'Defined fallback',
    'WebGL delegates picking to its internal Canvas renderer.'
  ],
  [
    'PNG and SVG export',
    'Native',
    'Defined fallback',
    'WebGL always delegates export to Canvas.'
  ]
]

export function mountRendererInspection(
  host: HTMLElement,
  publish: (result: unknown) => void
) {
  let snapshot: RenderSnapshot | undefined
  let renderer: WebGLGraphRenderer
  let invalidations = 0
  let last: Record<string, unknown> | undefined
  const capture: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(frame) {
      snapshot = frame
    },
    pick() {
      return null
    }
  }
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'api', label: 'API gateway', position: { x: -50, y: 0 } },
        { id: 'store', label: 'Data store', position: { x: 50, y: 0 } }
      ],
      edges: [
        {
          id: 'writes',
          source: 'api',
          target: 'store',
          attributes: { label: 'Writes' }
        }
      ]
    },
    viewport: createViewport({
      width: host.clientWidth,
      height: host.clientHeight
    }),
    interactionStyles: {
      selection: {
        node: { fill: '#be185d' },
        edge: { stroke: '#0f766e' }
      }
    },
    resizeObserverFactory: null,
    renderer: capture
  })
  engine.mount(host.ownerDocument.createElement('div'))
  const fallbackLabel = (reason: WebGLFallbackReason | undefined) =>
    reason ?? 'none'
  const featureLabels = (features: readonly WebGLUnsupportedFeature[]) =>
    features.join(', ')
  function attach(disableWebGL: boolean) {
    const active = new WebGLGraphRenderer({
      disableWebGL,
      pixelRatio: () => 1,
      labels: { mode: 'placement', pickable: true, showEdgeLabels: true }
    })
    active.setInvalidationHandler(() => {
      invalidations++
      if (!snapshot) return
      active.render(snapshot)
      // The code for dashes loads on demand and can change the backend.
      if (last) publish((last = { ...last, ...paintReport() }))
    })
    active.mount(host)
    return active
  }
  const paintReport = () => ({
    backend: renderer.backend,
    frameFallback: fallbackLabel(renderer.getFrameReport()?.fallbackReason)
  })
  renderer = attach(false)

  function run(action: RendererAction) {
    last = undefined
    if (action === 'detach') {
      renderer.unmount()
      let exportError: string | undefined
      try {
        renderer.exportSvg()
      } catch (error) {
        exportError = error instanceof Error ? error.message : String(error)
      }
      publish({
        action,
        childSurfaces: host.querySelectorAll('canvas').length,
        exportError
      })
      return
    }
    if (action === 'fallback') {
      renderer.destroy()
      renderer = attach(true)
    } else {
      renderer.mount(host)
    }
    const size = {
      width: Math.max(1, host.clientWidth - (action === 'resize' ? 36 : 0)),
      height: Math.max(1, host.clientHeight - (action === 'resize' ? 24 : 0))
    }
    engine.setViewport(size)
    engine.setInteractionState({
      selectedNodeIds: action === 'select' ? ['api'] : [],
      selectedEdgeIds: action === 'select' ? ['writes'] : []
    })
    engine.setStyleRules({
      edges: [
        {
          id: 'flow',
          appearance: {
            edge: {
              stroke: '#305c72',
              ...(action === 'dash' ? { strokeDash: [7, 3] } : {})
            }
          }
        }
      ]
    })
    engine.render()
    if (!snapshot) throw new Error('Graph snapshot is unavailable.')
    renderer.resize(size)
    renderer.render(snapshot)
    const api = worldToScreen(snapshot.viewport, { x: -50, y: 0 })
    const picked = renderer.pick(api)
    const image =
      action === 'export'
        ? renderer.exportImage({ scope: 'graph', pixelRatio: 1, padding: 14 })
        : undefined
    const svg =
      action === 'export'
        ? renderer.exportSvg({ scope: 'graph', padding: 14 })
        : undefined
    const placements = renderer.getLabelPlacements()
    const label = placements?.placements.find(
      (placement) => placement.ownerId === 'api'
    )
    const pickedLabel = label?.screenCenter
      ? renderer.pickLabel(label.screenCenter)
      : null
    last = {
      action,
      ...paintReport(),
      selection:
        action === 'select'
          ? {
              nodeFill: snapshot.nodes.find(({ id }) => id === 'api')?.style
                .fill,
              edgeStroke: snapshot.edges[0].style.stroke
            }
          : undefined,
      unsupported: featureLabels(detectUnsupportedFeatures(snapshot)),
      nodeCount: snapshot.nodes.length,
      size,
      invalidations,
      node: picked?.type === 'node' ? picked.nodeId : null,
      label: pickedLabel?.label?.text,
      drawnLabels: renderer
        .getItemLabels({ type: 'node', id: 'api' })
        .map(({ text }) => text),
      placementCount: placements?.placements.length ?? 0,
      image: image && {
        type: image.type,
        width: image.width,
        height: image.height
      },
      svg: svg && {
        type: svg.type,
        width: svg.width,
        height: svg.height,
        empty: svg.empty
      }
    }
    publish(last)
  }
  run('draw')
  return {
    run,
    destroy() {
      renderer.setInvalidationHandler(null)
      renderer.destroy()
      engine.destroy()
    }
  }
}
