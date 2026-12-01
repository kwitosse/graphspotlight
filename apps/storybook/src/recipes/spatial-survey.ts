import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  applySpatialViewState,
  attributeCoordinates,
  captureSpatialViewState,
  createSpatialRenderer,
  createSpatialSceneSource,
  darkSpatialTheme,
  describeSpatialNode,
  parseSpatialViewState,
  pickSpatialNode,
  pickSpatialNodes,
  projectPoint,
  projectScene,
  screenRay,
  serializeSpatialViewState,
  type LayerSpatialBinding,
  type SpatialCapabilities,
  type SpatialExportMetadata,
  type SpatialFrameStats,
  type SpatialGraphSource,
  type SpatialProjection,
  type SpatialScene,
  type SpatialSceneNode,
  type SpatialTheme,
  type SpatialViewport,
  type SpatialViewStateResult,
  type XyzSpatialBinding
} from '@graphspotlight/spatial'

const axes = {
  x: { label: 'East', unit: 'm' },
  y: { label: 'North', unit: 'm' },
  z: { label: 'Elevation', unit: 'm' }
}
const survey: XyzSpatialBinding = {
  kind: 'xyz',
  coordinates: attributeCoordinates('east', 'north', 'height'),
  units: 'm',
  axes,
  origin: 'Equipment floor survey'
}
const floors: LayerSpatialBinding = {
  kind: 'layers',
  origin: 'Rack position and floor assignment',
  layers: [
    { id: 'ground', label: 'Ground floor' },
    { id: 'upper', label: 'Upper floor' }
  ],
  layerOf: (node) =>
    typeof node.attributes.floor === 'string' ? node.attributes.floor : null,
  spacing: 36,
  axes: { z: { label: 'Floor separation' } }
}

function readScene(scene: SpatialScene) {
  const {
    kind,
    sourceVersion,
    axes,
    units,
    origin,
    nodes,
    edges,
    excludedNodes,
    excludedEdgeCount,
    layers,
    bounds,
    nodeByKey
  } = scene
  return {
    kind,
    sourceVersion,
    axes,
    units,
    origin,
    nodes: nodes.map(
      ({ id, key, label, position, attributes, provenance, layerId }) => ({
        id,
        key,
        label,
        position,
        floorAssignment: attributes.floor,
        provenance,
        layerId
      })
    ),
    edges: edges.map(
      ({ id, key, source, target, sourceKey, targetKey, directed, label }) => ({
        id,
        key,
        source,
        target,
        sourceKey,
        targetKey,
        directed,
        label
      })
    ),
    exclusions: excludedNodes.map(({ id, key, label, reason }) => ({
      id,
      key,
      label,
      reason
    })),
    excludedEdgeCount,
    layers: layers.map(({ id, label, index, z, nodeCount }) => ({
      id,
      label,
      index,
      z,
      nodeCount
    })),
    bounds: bounds && {
      minimum: bounds.min,
      maximum: bounds.max,
      center: bounds.center,
      radius: bounds.radius
    },
    gatewayLookup: nodeByKey.get('gateway')?.label
  }
}

function readFrame(stats: SpatialFrameStats) {
  const { frame, durationMs, nodes, edges, labels, sceneVersion, viewport } =
    stats
  return {
    frame,
    measured: Number.isFinite(durationMs),
    nodes,
    edges,
    labels,
    sceneVersion,
    viewport
  }
}

function readCapabilities({
  available,
  backend,
  nodePicking,
  edgePicking,
  keyboardTraversal,
  touch,
  rasterExport,
  svgExport,
  pdfExport,
  routedEdges,
  htmlNodes,
  groups,
  editing
}: SpatialCapabilities) {
  return {
    available,
    backend,
    nodePicking,
    edgePicking,
    keyboardTraversal,
    touch,
    rasterExport,
    svgExport,
    pdfExport,
    routedEdges,
    htmlNodes,
    groups,
    editing
  }
}

function readMetadata({
  format,
  version,
  projection,
  camera,
  viewport,
  sceneKind,
  sourceVersion,
  units,
  axes,
  placedNodes,
  excludedNodes,
  edges,
  excludedEdges,
  selection,
  limitations
}: SpatialExportMetadata) {
  return {
    format,
    version,
    projection,
    camera,
    viewport,
    sceneKind,
    sourceVersion,
    units,
    axes,
    placedNodes,
    excludedNodes,
    edges,
    excludedEdges,
    selection,
    limitations
  }
}

export function mountSpatialSurvey(
  container: HTMLElement,
  publish: (result: unknown) => void
) {
  const graph = createGraphStore({
    nodes: [
      {
        id: 'gateway',
        label: 'Ground gateway',
        position: { x: -55, y: 0 },
        attributes: { east: -55, north: 0, height: 0, floor: 'ground' }
      },
      {
        id: 'backup',
        label: 'Upper backup',
        position: { x: -55, y: 0 },
        attributes: { east: -55, north: 0, height: 36, floor: 'upper' }
      },
      {
        id: 'audit',
        label: 'Audit cabinet',
        position: { x: 55, y: 24 },
        attributes: { east: 55, north: -24, height: 36, floor: 'upper' }
      },
      {
        id: 'pending',
        label: 'Awaiting survey',
        attributes: { floor: 'unassigned' }
      }
    ],
    edges: [
      {
        id: 'uplink',
        source: 'gateway',
        target: 'backup',
        label: 'Vertical cable',
        directed: true
      },
      {
        id: 'mirror',
        source: 'backup',
        target: 'audit',
        label: 'Replication',
        directed: true
      },
      { id: 'planned', source: 'audit', target: 'pending' }
    ]
  })
  const initialVersion = graph.getVersion()
  const upstream: SpatialGraphSource = {
    snapshot: () => graph.snapshot(),
    getVersion: () => graph.getVersion(),
    onAny: (callback) => graph.onAny(callback)
  }
  const source = createSpatialSceneSource(upstream, survey)
  let selection: GraphId | null = null
  let hover: string | undefined
  let lastFrame: ReturnType<typeof readFrame> | undefined
  let changes = 0
  let bookmark: string | undefined
  const theme: SpatialTheme = {
    ...darkSpatialTheme,
    background: '#19213a',
    node: '#7de3c0',
    edge: '#9fadd0',
    label: '#f4f2ff',
    labelHalo: 'rgba(20, 28, 50, 0.94)',
    selection: '#e8b520',
    hover: '#ffc1b1',
    plane: '#6c678e',
    planeLabel: '#c9c3ee',
    axisX: '#f2a478',
    axisY: '#78e4c4',
    axisZ: '#adb5ff',
    font: '13px system-ui'
  }
  const radius = 11
  const renderer = createSpatialRenderer({
    container,
    scene: source,
    label: 'Equipment floor projection',
    theme,
    camera: {
      projection: 'orthographic',
      yaw: -Math.PI / 4,
      pitch: Math.PI / 6
    },
    labels: 'auto',
    labelLimit: 6,
    dropLines: true,
    nodeRadius: radius,
    nodeColor(node) {
      return node.layerId === 'upper' ? '#c1a1ff' : theme.node
    },
    fallbackText: 'Canvas 2D is needed for the equipment projection.',
    wheel: 'with-modifier',
    onSelectionChange: (target) => {
      selection = target?.id ?? null
    },
    onHoverChange: (target) => {
      hover = target?.label
    },
    onFrame: (stats) => {
      lastFrame = readFrame(stats)
    }
  })
  const stop = source.subscribe(() => {
    changes++
  })
  let active = true

  const inspectPicking = () => {
    const scene = renderer.getScene()
    const viewport: SpatialViewport = renderer.getViewport()
    const camera = renderer.getCamera()
    const projected = projectScene(scene, camera, viewport, {
      nodeRadius: radius,
      perspectiveScaleRange: [0.7, 1.4]
    })
    const point = renderer.project('gateway')
    const gateway = projected.byKey.get('gateway')
    if (!point || !gateway) return null
    const frame = projected.frame
    const projection = projectPoint(frame, gateway.node.position)
    const foremost = pickSpatialNode(projected, point)
    const reportHit = ({
      kind,
      id,
      key,
      node,
      worldPoint,
      screenPoint,
      depth,
      distance,
      ray
    }: NonNullable<typeof foremost>) => ({
      kind,
      id,
      key,
      label: node.label,
      worldPoint,
      screenPoint: { x: screenPoint.x, y: screenPoint.y },
      depth,
      distance,
      ray: { origin: ray.origin, direction: ray.direction }
    })
    return {
      depth: projected.depthRange && {
        near: projected.depthRange.near,
        far: projected.depthRange.far
      },
      rendererProjection: {
        x: point.x,
        y: point.y,
        depth: point.depth,
        visible: point.visible,
        clipped: !point.inViewport
      },
      cursorRay: screenRay(frame, { x: point.x, y: point.y }),
      sceneKind: projected.scene.kind,
      viewport: { width: viewport.width, height: viewport.height },
      renderOrder: projected.nodes.map(
        ({ node, x, y, depth, radius, visible }) => ({
          id: node.id,
          x,
          y,
          depth,
          radius,
          visible
        })
      ),
      point: {
        x: projection.x,
        y: projection.y,
        depth: projection.depth,
        visible: projection.visible,
        pixelsPerUnit: projection.pixelsPerUnit
      },
      frame: {
        eye: frame.eye,
        forward: frame.forward,
        right: frame.right,
        up: frame.up,
        focal: frame.focal,
        viewport: frame.viewport,
        camera: frame.camera
      },
      foremost: foremost && reportHit(foremost),
      stack: pickSpatialNodes(projected, point).map(reportHit),
      drawnStack: renderer
        .pickAll({ x: point.x, y: point.y })
        .map(({ id }) => id),
      selectedHit: renderer.pick({ x: point.x, y: point.y })?.id
    }
  }
  function describe(node: SpatialSceneNode | null) {
    return node && describeSpatialNode(node, renderer.getScene())
  }
  function inspect(action: string, result?: unknown) {
    if (!active) return
    renderer.render()
    publish({
      action,
      binding: source.getBinding().kind,
      surface: {
        canvasAttached: Boolean(renderer.canvas?.isConnected),
        viewport: renderer.getViewport(),
        rendererDisposed: renderer.disposed,
        sourceDisposed: source.disposed
      },
      updates: changes,
      graphVersionUnchanged: graph.getVersion() === initialVersion,
      scene: readScene(source.getScene()),
      frame: lastFrame,
      selection,
      hover,
      selected: describe(renderer.getSelection()),
      highlight: renderer.getHighlight(),
      capabilities: readCapabilities(renderer.getCapabilities()),
      picking: inspectPicking(),
      result
    })
  }
  function applyBookmark(input: string) {
    const checked: SpatialViewStateResult = parseSpatialViewState(input)
    if (!checked.ok) {
      inspect('invalid camera bookmark', {
        reason: checked.reason,
        message: checked.message
      })
      return
    }
    const result = applySpatialViewState(renderer, checked.state)
    inspect('restored camera bookmark', {
      valid: checked.ok,
      camera: result.camera,
      selection: result.selection,
      sceneKindChanged: result.sceneKindChanged,
      projection: renderer.getCamera().projection
    })
  }

  inspect('survey loaded')
  return {
    async chooseBinding(kind: 'xyz' | 'layers') {
      source.setBinding(kind === 'xyz' ? survey : floors)
      await Promise.resolve()
      if (!active) return
      renderer.fit()
      inspect('binding changed')
    },
    changeProjection(projection: SpatialProjection) {
      renderer.setCamera({ projection })
      inspect('projection changed')
    },
    viewFromAbove() {
      renderer.setView('top')
      inspect('top view')
    },
    focusBackup() {
      const found = renderer.focusNode('backup')
      renderer.select('backup')
      renderer.setHighlight(['gateway', 'backup'])
      inspect('focused upper backup', { found })
    },
    nextTarget() {
      const item = renderer.selectAdjacent(1)
      inspect('advanced selection', { next: item?.id })
    },
    async exportCurrent() {
      const metadata = renderer.exportMetadata()
      const image = await renderer.exportPng()
      inspect('captured spatial projection', {
        type: image.type,
        bytes: image.size,
        metadata: readMetadata(metadata)
      })
    },
    saveCamera() {
      bookmark = serializeSpatialViewState(captureSpatialViewState(renderer))
      inspect('saved camera bookmark', { bytes: bookmark.length })
    },
    restoreCamera() {
      if (bookmark === undefined) return undefined
      applyBookmark(bookmark)
      return renderer.getCamera().projection
    },
    tryBrokenBookmark() {
      applyBookmark('{')
    },
    releaseResources() {
      stop()
      renderer.dispose()
      source.dispose()
      active = false
      publish({
        action: 'released projection',
        rendererDisposed: renderer.disposed,
        sourceDisposed: source.disposed,
        canvasAttached: Boolean(renderer.canvas?.isConnected)
      })
    },
    destroy() {
      if (!active) return
      active = false
      stop()
      renderer.dispose()
      source.dispose()
    }
  }
}
