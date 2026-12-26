import {
  createGraphEngine,
  type AdditionalLabelReportEntry,
  type EdgeAppearance,
  type GraphEdgeAnchorInput,
  type GraphEdgeAnchorResolver,
  type GraphEdgeAnchors,
  type ResolvedGraphStyleRules
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  placeRenderLabels,
  resolveEdgeGeometries,
  resolveEdgeMarkerGeometries,
  resolveInteractionStyles,
  type CanvasNodeVisual,
  type EdgeMarkerBounds,
  type GraphImageExportOptions,
  type GraphRenderer,
  type GraphRenderFrame,
  type LabelBoundsMeasurer,
  type LabelPickResult,
  type LabelPlacementContext,
  type LabelPlacementOptions,
  type LabelStyleInput,
  type LabelTextMetrics,
  type NodeLabelSizeOptions,
  type NodeStyleInput,
  type NodePickResult,
  type RenderLabelLayoutOptions,
  type RenderSnapshot,
  type ResolvedInteractionStyleSet
} from '@graphspotlight/renderer'
import {
  fitSceneExtents,
  type SceneExtentItem
} from '@graphspotlight/renderer/internal'

export type FootprintAction =
  | 'inspect'
  | 'obstacle'
  | 'hide edge labels'
  | 'fit'
  | 'ports'
  | 'scaled export'

const body: NodeStyleInput = { radius: 21, fill: '#176a6b', stroke: '#184a53' }
const text: LabelStyleInput = {
  fill: '#293746',
  fontSize: 15,
  fontWeight: '600'
}
const sizeToNode: NodeLabelSizeOptions = {
  basis: 'screen',
  reference: 38,
  min: 0.8,
  max: 1.3
}
const labels: RenderLabelLayoutOptions = {
  mode: 'placement',
  pickable: true,
  sizeToNode,
  placementGap: 9,
  showEdgeLabels: true,
  maxPlacementMs: 80
}
const linkStyle: EdgeAppearance = {
  edge: { startMarker: { shape: 'circle', size: 10 } },
  label: { fill: '#304961', fontSize: 13 }
}

function labelOwner({
  id,
  ownerType,
  ownerId,
  status
}: AdditionalLabelReportEntry) {
  return { id, ownerType, ownerId, status }
}

function extentSummary({
  center,
  halfWidth,
  halfHeight,
  labelBelow,
  margin
}: SceneExtentItem) {
  return {
    center,
    width: 2 * halfWidth,
    height: 2 * halfHeight,
    labelBelow: labelBelow && {
      width: labelBelow.width,
      height: labelBelow.height
    },
    margin: margin && {
      top: margin.top,
      right: margin.right,
      bottom: margin.bottom,
      left: margin.left
    }
  }
}

function pickedNodeLabel(node: NodePickResult) {
  return node.label?.text
}

function routePort({ source, target }: GraphEdgeAnchorInput): GraphEdgeAnchors {
  return {
    source: { x: source.position.x + 15, y: source.position.y + 8 },
    target: { x: target.position.x - 42, y: target.position.y + 12 },
    waypoints: [
      { x: -10, y: 54 },
      { x: 20, y: 54 }
    ]
  }
}

const serviceChip: CanvasNodeVisual = {
  bounds: () => ({ minX: -16, minY: -11, maxX: 16, maxY: 11 }),
  selectionBounds: () => ({ minX: -10, minY: -8, maxX: 10, maxY: 8 }),
  draw(context) {
    context.fillStyle = '#176a6b'
    context.fillRect(-16, -11, 32, 22)
    context.fillStyle = '#f3e7ba'
    context.fillRect(-11, -3, 22, 6)
  },
  hitTest({ x, y }) {
    return Math.abs(x) <= 16 && Math.abs(y) <= 11
  }
}

export function mountFootprintInspector(
  host: HTMLElement,
  emit: (value: unknown) => void
) {
  let painted: RenderSnapshot | undefined
  let frameTime: number | undefined
  let latestAnchors: GraphEdgeAnchors | undefined
  const anchorResolver: GraphEdgeAnchorResolver = (input) => {
    const next = routePort(input)
    latestAnchors = next
    return next
  }
  const canvas = new CanvasGraphRenderer({
    labels,
    visuals: { node: (item) => (item.id === 'gateway' ? serviceChip : null) }
  })
  const surface: GraphRenderer = {
    setInvalidationHandler: (handler) => canvas.setInvalidationHandler(handler),
    mount: (element) => canvas.mount(element),
    unmount: () => canvas.unmount(),
    destroy: () => canvas.destroy(),
    resize: (size) => canvas.resize(size),
    render(snapshot, frame?: GraphRenderFrame) {
      painted = snapshot
      frameTime = frame?.timeMs
      canvas.render(snapshot, frame)
    },
    pick: (point) => canvas.pick(point),
    pickLabel: (point, snapshot) => canvas.pickLabel(point, snapshot),
    getItemLabels: (item) => canvas.getItemLabels(item),
    getCustomNodeBounds: (snapshot) => canvas.getCustomNodeBounds(snapshot),
    getCustomNodeSelectionBounds: (snapshot) =>
      canvas.getCustomNodeSelectionBounds(snapshot)
  }
  const interaction = {
    hover: { node: { stroke: '#225f92' } },
    selection: { node: { stroke: '#a45230' } }
  }
  const engine = createGraphEngine({
    renderer: surface,
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -80, y: 0 } },
        { id: 'storage', label: 'Persistent store', position: { x: 80, y: 0 } }
      ],
      edges: [
        {
          id: 'writes',
          source: 'gateway',
          target: 'storage',
          directed: true,
          label: 'Writes'
        }
      ]
    },
    theme: { node: body, label: text, parallelEdges: 'symmetric' },
    interactionStyles: interaction,
    styleRules: {
      edges: [
        {
          id: 'write-route',
          appearance: linkStyle
        }
      ]
    }
  })
  engine.mount(host)
  engine.updateNodeMeasurements([{ id: 'storage', width: 90, height: 48 }])
  const meter = host.ownerDocument.createElement('canvas').getContext('2d')
  if (!meter) throw new Error('A Canvas text measurement context is required.')
  let right = 0
  const measure: LabelBoundsMeasurer = ({ style, text }) => {
    meter.font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
    const values: LabelTextMetrics = meter.measureText(text)
    right = values.actualBoundingBoxRight ?? values.width
    return { width: values.width, height: style.fontSize }
  }
  function markerBounds({ minX, minY, maxX, maxY }: EdgeMarkerBounds) {
    return { minX, minY, maxX, maxY }
  }
  function renderBitmap(request: GraphImageExportOptions) {
    const image = canvas.exportImage(request)
    return { scale: request.scale, width: image.width, type: image.type }
  }
  function run(action: FootprintAction) {
    if (action === 'ports') {
      engine.setEdgeAnchors(anchorResolver)
      engine.setAdditionalLabels([
        {
          id: 'port-note',
          ownerType: 'edge',
          ownerId: 'writes',
          text: 'Re-routed traffic',
          pathAnchor: { position: 'target', distance: 18 }
        },
        {
          id: 'upstream-note',
          ownerType: 'node',
          ownerId: 'missing-source',
          text: 'Source pending'
        }
      ])
    }
    engine.render()
    const snapshot = painted
    if (!snapshot) return
    const positions = canvas.getLabelPlacements()?.placements ?? []
    const focalLabel = positions.find(({ ownerId }) => ownerId === 'gateway')
    const pick: LabelPickResult | null | undefined = focalLabel?.screenCenter
      ? surface.pickLabel?.(focalLabel.screenCenter, snapshot)
      : null
    const options: LabelPlacementOptions = {
      placementGap: action === 'obstacle' ? 16 : 9,
      showEdgeLabels: action !== 'hide edge labels',
      maxPlacementMs: 80
    }
    const context: LabelPlacementContext = {
      clipToViewport: action !== 'fit',
      geometryTolerance: 2,
      obstacles:
        action === 'obstacle' && focalLabel?.bounds ? [focalLabel.bounds] : []
    }
    const placement = placeRenderLabels(snapshot, measure, options, context)
    const edge = snapshot.edges[0]
    const path = resolveEdgeGeometries(snapshot).get(edge.key)
    const markers = path
      ? resolveEdgeMarkerGeometries(edge, path).map(({ bounds }) =>
          markerBounds(bounds)
        )
      : []
    const drawingBounds = surface.getCustomNodeBounds?.(snapshot).get('gateway')
    const selectionBounds = surface
      .getCustomNodeSelectionBounds?.(snapshot)
      .get('gateway')
    const styles: ResolvedInteractionStyleSet =
      resolveInteractionStyles(interaction)
    const { dimmed, highlight, hover, focus, selection, drag } = styles
    const extents: SceneExtentItem[] = snapshot.nodes.map((node) => {
      const nodeLabel = snapshot.labels.find((item) => item.ownerId === node.id)
      return {
        center: node.position,
        halfWidth: node.size.width / 2,
        halfHeight: node.size.height / 2,
        margin: { top: 4, right: 4, bottom: 0, left: 4 },
        labelBelow: nodeLabel
          ? { ...measure(nodeLabel), height: nodeLabel.style.fontSize + 9 }
          : undefined
      }
    })
    const viewport =
      action === 'fit'
        ? engine.setViewport(
            fitSceneExtents(snapshot.viewport, extents, { padding: 30 })
          )
        : snapshot.viewport
    const stylesInUse: ResolvedGraphStyleRules = engine.getStyleRules()
    const resolved = stylesInUse.edges[0]?.appearance
    const labelColor =
      resolved && typeof resolved !== 'function' ? resolved.label?.fill : null
    const widths =
      action === 'scaled export'
        ? [
            renderBitmap({
              scope: 'graph',
              scale: 1,
              padding: 4,
              pixelRatio: 1
            }),
            renderBitmap({
              scope: 'graph',
              scale: 2,
              padding: 4,
              pixelRatio: 1
            })
          ]
        : undefined
    emit({
      action,
      extents: extents.map(extentSummary),
      path: path?.kind,
      targetAnchor: latestAnchors?.target,
      bends: latestAnchors?.waypoints,
      additionalLabels: engine.getAdditionalLabelReport().map(labelOwner),
      labelColor,
      exports: widths,
      frameTime,
      viewport,
      markers,
      startMarker: edge.style.startMarker?.shape,
      parallelEdges: snapshot.theme.parallelEdges,
      drawingBounds: drawingBounds && {
        minX: drawingBounds.minX,
        minY: drawingBounds.minY,
        maxX: drawingBounds.maxX,
        maxY: drawingBounds.maxY
      },
      selectionBounds,
      measuredBody: snapshot.nodes[1].boundary,
      pickedLabel: pick && {
        text: pick.type === 'node' ? pickedNodeLabel(pick) : pick.label.text,
        center: pick.label.screenCenter,
        horizontalBounds: [pick.label.bounds.left, pick.label.bounds.right]
      },
      labelRight: right,
      placement: placement.placements.map(
        ({ ownerId, ownerType, status, bounds }) => ({
          ownerId,
          ownerType,
          status,
          bounds
        })
      ),
      obstacle: context.obstacles?.[0],
      styleOverrides: { dimmed, highlight, hover, focus, selection, drag }
    })
  }
  run('inspect')
  return { run, close: () => engine.destroy() }
}
