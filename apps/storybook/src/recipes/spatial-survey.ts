import { createGraphStore, type GraphId } from '@graphspotlight/core'
import {
  attributeCoordinates,
  createSpatialRenderer,
  createSpatialSceneSource,
  darkSpatialTheme,
  describeSpatialNode,
  pickSpatialNode,
  pickSpatialNodes,
  projectPoint,
  projectScene,
  type LayerSpatialBinding,
  type SpatialCapabilities,
  type SpatialExportMetadata,
  type SpatialFrameStats,
  type SpatialGraphSource,
  type SpatialProjection,
  type SpatialScene,
  type SpatialSceneNode,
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
  const theme = {
    ...darkSpatialTheme,
    background: '#19213a',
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
      return node.layerId === 'upper' ? '#c1a1ff' : '#7de3c0'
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
    const viewport = renderer.getViewport()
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
      screenPoint,
      depth,
      distance,
      ray: { origin: ray.origin, direction: ray.direction }
    })
    return {
      depth: projected.depthRange,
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
      drawnStack: renderer.pickAll(point).map(({ id }) => id),
      selectedHit: renderer.pick(point)?.id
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
    destroy() {
      active = false
      stop()
      renderer.dispose()
      source.dispose()
    }
  }
}
