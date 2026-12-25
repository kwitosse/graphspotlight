import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createGraphStore, type GraphSnapshot } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  attachInvestigationTable,
  sourceId
} from '../../../shared/graph-table.js'
import '../../../shared/graph-table.css'
import {
  projectGraphInvestigation,
  type GraphInvestigationResult
} from '@graphspotlight/analytics'
import { createHighlightState } from '@graphspotlight/interactions'
import { ExplorerInvestigations } from './investigations.js'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import { Graph, useGraphSelector, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  panBy,
  resolveEdgeGeometries,
  zoomAt,
  type EdgePathGeometry,
  type RenderSnapshot,
  type GraphRenderFrame
} from '@graphspotlight/renderer'
import {
  sourceGraph as commerceGraph,
  serviceMap,
  compactServiceMap,
  kinds as commerceKinds,
  colors,
  darkColors,
  type Kind,
  type ComponentData,
  type ConnectionData
} from './data'
import { paletteSwaps, swapPaint } from '../../../shared/paint-swap.js'
import '../../../shared/product.css'
import './style.css'
import {
  paintProductStrokes,
  productMode,
  productPaint
} from '../../../shared/product-paint.js'
import {
  mountAppearance,
  type ColorMode
} from '../../../shared/product-appearance.js'
import {
  createConnectionHighlight,
  createDirectedPathHighlight,
  createDirectNeighborhoodHighlight,
  createSearchHighlight,
  emptyExplorerHighlight
} from './highlighting'
import { frameGraphImage } from '../../../shared/export-frame.js'

import {
  workspaceGraph,
  workspaceDataset,
  manifestUrl
} from './workspace-data.js'

const query = new URLSearchParams(window.location.search)
const realWorkspace = query.get('dataset') === 'workspace'
const datasetView =
  query.get('view') === 'storybook' && window.parent !== window
    ? '&view=storybook'
    : ''
const sourceGraph = realWorkspace ? workspaceGraph : commerceGraph
const kinds: readonly Kind[] = realWorkspace ? ['Package'] : commerceKinds
const entryNode = realWorkspace ? '@graphspotlight/react' : 'orders'
const initialPaint = productPaint()
const graphTheme = {
  backgroundColor: initialPaint.page,
  node: { radius: 17, stroke: initialPaint.outline, strokeWidth: 2 },
  edge: {
    stroke: initialPaint.edge,
    strokeWidth: 1.7,
    arrow: { end: true, size: 9 }
  },
  label: { fill: initialPaint.text, fontSize: 12, fontWeight: '600' }
}
const interactionStyles = {
  dimmed: { label: { fill: initialPaint.muted } },
  highlight: {
    node: { stroke: initialPaint.path, strokeWidth: 3 },
    edge: { stroke: initialPaint.path, strokeWidth: 4, arrow: { size: 14 } },
    label: { fill: initialPaint.text, fontWeight: '700' }
  },
  focus: { node: { stroke: initialPaint.outline, strokeWidth: 2 } },
  hover: {
    node: { stroke: initialPaint.hover, strokeWidth: 4 },
    edge: { stroke: initialPaint.hover, strokeWidth: 3 }
  },
  selection: {
    node: { stroke: initialPaint.outline, strokeWidth: 2 },
    edge: { stroke: initialPaint.accent, strokeWidth: 4, arrow: { size: 13 } }
  }
}
const defaultLayout = realWorkspace ? 'force' : 'service-map'
// The sample map has fixed rows with labels below the nodes.
const mapFit = {
  padding: { top: 24, bottom: 32, left: 12, right: 12 },
  extent: 'rendered'
} as const
const packageScope = '@graphspotlight/'
// The engine measures the full package names. Reserve space for the shorter
// canvas labels instead, especially on narrow screens.
const standardFit = realWorkspace
  ? { padding: 60, extent: 'positions' as const }
  : { padding: 32, extent: 'rendered' as const }
const darkCategorySwaps = paletteSwaps(colors, darkColors)

// On the dark page, category fills take their dark counterparts and items
// dimmed by a highlight stay visible as context instead of fading out.
function paintForMode<N, E>(
  snapshot: RenderSnapshot<N, E>
): RenderSnapshot<N, E> {
  if (productMode() !== 'dark') return snapshot
  const swapped = swapPaint(snapshot, darkCategorySwaps)
  const { highlightedNodeIds, highlightedEdgeIds } = snapshot.interaction
  if (highlightedNodeIds.length === 0 && highlightedEdgeIds.length === 0)
    return swapped
  const nodes = new Set(highlightedNodeIds)
  const edges = new Set(highlightedEdgeIds)
  return {
    ...swapped,
    nodes: swapped.nodes.map((node) =>
      nodes.has(node.id) || node.style.opacity >= 0.4
        ? node
        : { ...node, style: { ...node.style, opacity: 0.4 } }
    ),
    edges: swapped.edges.map((edge) =>
      edges.has(edge.id) || edge.style.opacity >= 0.3
        ? edge
        : { ...edge, style: { ...edge.style, opacity: 0.3 } }
    )
  }
}

// Theme is a construction option. The renderer resolves product paint without
// replacing the engine, source data, camera or selection.
class ExplorerRenderer extends CanvasGraphRenderer<
  ComponentData,
  ConnectionData
> {
  override render(
    snapshot: RenderSnapshot<ComponentData, ConnectionData>,
    frame?: GraphRenderFrame
  ): void {
    const paint = productPaint()
    const scene = paintForMode(paintProductStrokes(snapshot, initialPaint))
    // The common workspace scope obscures nearby nodes. Keep full names in
    // search, the inspector and the table, and compact only the canvas labels.
    const labels = realWorkspace
      ? scene.labels.map((label) =>
          label.text.startsWith(packageScope)
            ? { ...label, text: label.text.slice(packageScope.length) }
            : label
        )
      : scene.labels
    super.render(
      {
        ...scene,
        labels,
        theme: { ...snapshot.theme, backgroundColor: paint.page }
      },
      frame
    )
  }
}
// The live renderer, kept so the export action uses the same paint and scene.
let liveRenderer: ExplorerRenderer | null = null
const rendererFactory = () => {
  const renderer = new ExplorerRenderer({
    // nodeGap reserves the outer focus ring (radius + 8 + 1.25 px stroke).
    labels: {
      mode: 'automatic',
      minZoom: realWorkspace ? 0.65 : 0.5,
      ...(realWorkspace ? {} : { haloWidth: 5 }),
      showEdgeLabels: false,
      nodeGap: 12
    }
  })
  liveRenderer = renderer
  renderer.addLayer({
    id: 'explorer-node-rings',
    type: 'canvas',
    // Rings paint above nodes but below labels, so they never cover names.
    order: 'decoration',
    draw(context, { snapshot, viewport, worldToScreen }) {
      const { selectedNodeIds, focusedNodeId } = snapshot.interaction
      const paint = productPaint()
      for (const node of snapshot.nodes) {
        const selected = selectedNodeIds.includes(node.id)
        const focused = focusedNodeId === node.id
        if (!selected && !focused) continue
        const center = worldToScreen(node.position)
        const radius = node.radius * viewport.zoom
        if (selected) {
          context.strokeStyle = paint.accent
          context.lineWidth = 3
          context.beginPath()
          context.arc(center.x, center.y, radius + 2, 0, 2 * Math.PI)
          context.stroke()
        }
        if (focused) {
          context.strokeStyle = paint.focus
          context.lineWidth = 2.5
          context.setLineDash([5, 3])
          context.beginPath()
          context.arc(
            center.x,
            center.y,
            radius + (selected ? 8 : 6),
            0,
            2 * Math.PI
          )
          context.stroke()
          context.setLineDash([])
        }
      }
    }
  })
  // Labels are painted above edges, so a selected connection's arrowhead can
  // disappear under its target label. Repaint the selected connection on top
  // with an emphasized arrowhead and a protocol chip (VIS-06 / V11).
  renderer.addLayer({
    id: 'explorer-selected-connection',
    type: 'canvas',
    order: 'overlay',
    draw(context, { snapshot }) {
      const { selectedEdgeIds } = snapshot.interaction
      if (selectedEdgeIds.length === 0) return
      const edges = snapshot.edges.filter((edge) =>
        selectedEdgeIds.includes(edge.id)
      )
      if (edges.length === 0) return
      const geometries = resolveEdgeGeometries(snapshot)
      const paint = productPaint()
      for (const edge of edges) {
        const geometry = geometries.get(edge.key)
        if (!geometry) continue
        const width = Math.max(edge.style.strokeWidth, 4)
        context.save()
        context.lineCap = 'round'
        context.strokeStyle = paint.page
        context.lineWidth = width + 4
        traceEdge(context, geometry)
        context.stroke()
        context.strokeStyle = paint.accent
        context.lineWidth = width
        traceEdge(context, geometry)
        context.stroke()
        if (edge.directed && edge.style.arrow.end)
          drawArrowhead(context, geometry, 16, paint.accent, paint.page)
        const text = edge.data?.protocol
        if (text) drawChip(context, geometry.label, text, paint)
        context.restore()
      }
    }
  })
  return renderer
}

function traceEdge(
  context: CanvasRenderingContext2D,
  geometry: EdgePathGeometry
): void {
  context.beginPath()
  switch (geometry.kind) {
    case 'line':
      context.moveTo(geometry.source.x, geometry.source.y)
      context.lineTo(geometry.target.x, geometry.target.y)
      break
    case 'quadratic':
      context.moveTo(geometry.source.x, geometry.source.y)
      context.quadraticCurveTo(
        geometry.control.x,
        geometry.control.y,
        geometry.target.x,
        geometry.target.y
      )
      break
    case 'polyline':
      geometry.points.forEach((point, index) =>
        index === 0
          ? context.moveTo(point.x, point.y)
          : context.lineTo(point.x, point.y)
      )
      break
    case 'loop':
      context.arc(
        geometry.center.x,
        geometry.center.y,
        geometry.radius,
        geometry.startAngle,
        geometry.endAngle,
        geometry.counterclockwise
      )
      break
  }
}

function drawArrowhead(
  context: CanvasRenderingContext2D,
  geometry: EdgePathGeometry,
  size: number,
  fill: string,
  outline: string
): void {
  const { target, arrowFrom } = geometry
  const angle = Math.atan2(target.y - arrowFrom.y, target.x - arrowFrom.x)
  const spread = Math.PI / 7
  context.beginPath()
  context.moveTo(target.x, target.y)
  context.lineTo(
    target.x - size * Math.cos(angle - spread),
    target.y - size * Math.sin(angle - spread)
  )
  context.lineTo(
    target.x - size * Math.cos(angle + spread),
    target.y - size * Math.sin(angle + spread)
  )
  context.closePath()
  context.lineJoin = 'round'
  context.strokeStyle = outline
  context.lineWidth = 3
  context.stroke()
  context.fillStyle = fill
  context.fill()
}

function drawChip(
  context: CanvasRenderingContext2D,
  at: { readonly x: number; readonly y: number },
  text: string,
  paint: ReturnType<typeof productPaint>
): void {
  context.font = '700 11px system-ui, sans-serif'
  const width = context.measureText(text).width + 14
  const height = 20
  const x = at.x - width / 2
  const y = at.y - height / 2
  context.beginPath()
  context.roundRect(x, y, width, height, height / 2)
  context.fillStyle = paint.page
  context.fill()
  context.strokeStyle = paint.accent
  context.lineWidth = 1.5
  context.stroke()
  context.fillStyle = paint.text
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, at.x, at.y + 0.5)
}
type Selected = { kind: 'node' | 'edge'; id: string | number } | null
// Inside the Storybook frame the page shows only the search and the path.
const embedded = datasetView !== ''
const initialPath = realWorkspace
  ? { source: '@graphspotlight/react', target: '@graphspotlight/core' }
  : { source: 'storefront', target: 'postgres' }
const initialSource = createGraphStore(sourceGraph).snapshot()
const snapshotSelector = (
  snapshot: GraphSnapshot<ComponentData, ConnectionData> | null
) => snapshot ?? initialSource
const typeFilter = 'explorer-component-types'

function App(): React.ReactElement {
  const [colorMode, setColorMode] = React.useState<ColorMode>(productMode)
  React.useEffect(
    () =>
      mountAppearance(
        document.documentElement,
        document.querySelector<HTMLSelectElement>('#appearance')!,
        matchMedia('(prefers-color-scheme: dark)'),
        () => localStorage,
        setColorMode
      ),
    []
  )
  const api = React.useRef<GraphRef<ComponentData, ConnectionData> | null>(null)
  const frame = React.useRef<HTMLDivElement>(null)
  const compact = React.useRef(false)
  const autoFit = React.useRef(true)
  const dragged = React.useRef(false)
  const [query, setQuery] = React.useState('')
  const [types, setTypes] = React.useState<readonly Kind[]>(kinds)
  const [layoutName, setLayoutName] = React.useState(defaultLayout)
  const fitOptions = layoutName === 'service-map' ? mapFit : standardFit
  const [engine, setEngine] = React.useState<GraphEngine<
    ComponentData,
    ConnectionData
  > | null>(null)
  // Layout runs are asynchronous; mirror them so the canvas can say what it is
  // doing instead of showing an empty frame before the first positions land.
  const [layoutPending, setLayoutPending] = React.useState(true)
  const [graphReady, setGraphReady] = React.useState(false)
  React.useEffect(() => {
    if (!engine) return
    let active = true
    const sync = () =>
      queueMicrotask(() => {
        if (!active) return
        const pending = engine.getDiagnostics().runtime.activeLayouts > 0
        setLayoutPending(pending)
        if (!pending) {
          setGraphReady(true)
          setZoom(engine.getViewport().zoom)
        }
      })
    sync()
    const off = engine.onAnyLifecycle((event) => {
      if (event.type.startsWith('layout:')) sync()
    })
    return () => {
      active = false
      off()
    }
  }, [engine])
  React.useEffect(() => {
    if (!engine) return
    const paint = productPaint()
    engine.setStyleRules({
      nodes: [
        {
          id: 'explorer-appearance',
          appearance: {
            node: { stroke: paint.outline },
            label: { fill: paint.text }
          }
        }
      ],
      edges: [
        {
          id: 'explorer-appearance',
          appearance: {
            edge: { stroke: paint.edge },
            label: { fill: paint.text }
          }
        }
      ]
    })
  }, [engine, colorMode])
  const [visible, setVisible] = React.useState(initialSource)
  const [selected, reportSelection] = React.useState<Selected>(null)
  const searchField = React.useRef<HTMLInputElement>(null)
  const detailsRegion = React.useRef<HTMLElement>(null)
  const pendingDetailsFocus = React.useRef(false)
  const traceControl = React.useRef<HTMLElement>(null)
  const tableSlot = React.useRef<HTMLDivElement>(null)
  const table = React.useRef<ReturnType<
    typeof attachInvestigationTable
  > | null>(null)
  React.useLayoutEffect(() => {
    if (pendingDetailsFocus.current && selected === null) {
      pendingDetailsFocus.current = false
      focusAndReveal(detailsRegion.current)
    }
  }, [selected])
  const investigationSource = useGraphSelector(engine, snapshotSelector)
  const setSelected = (item: Selected) => {
    api.current?.setSelection({
      selectedNodeIds: item?.kind === 'node' ? [item.id] : [],
      selectedEdgeIds: item?.kind === 'edge' ? [item.id] : []
    })
    if (item)
      table.current?.focus(
        item.kind === 'node'
          ? { type: 'node', nodeId: item.id }
          : { type: 'edge', edgeId: item.id }
      )
  }
  const [error, setError] = React.useState('')
  const [zoom, setZoom] = React.useState(1)
  const [pathEndpoints, setPathEndpoints] = React.useState(initialPath)
  const [investigation, setInvestigation] =
    React.useState<GraphInvestigationResult | null>(null)
  const [highlightResult, setHighlightResult] = React.useState(
    emptyExplorerHighlight()
  )
  const layout = React.useMemo(
    () =>
      layoutName === 'service-map'
        ? serviceMap
        : layoutName === 'circular'
          ? createCircularLayout({ radius: 220 })
          : layoutName === 'grid'
            ? createGridLayout({ columns: 4, cellWidth: 155, cellHeight: 120 })
            : layoutName === 'hierarchical'
              ? createHierarchicalLayout({
                  direction: 'LR',
                  rankSpacing: 120,
                  nodeSpacing: 75
                })
              : createForceLayout({
                  iterations: 180,
                  linkDistance: 125,
                  collisionRadius: 45,
                  seed: 7
                }),
    [layoutName]
  )
  const graph = visible
  const investigationVisible = visible

  React.useEffect(() => {
    if (!engine || engine !== api.current?.getEngine() || !tableSlot.current)
      return
    const mounted = attachInvestigationTable(tableSlot.current, engine)
    table.current = mounted
    const readView = () => {
      const state = engine.getViewState()
      if (state.status === 'current') setVisible(state.snapshot)
    }
    const readSelection = () => {
      const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
      const view = engine.getViewState()
      if (view.status !== 'current') return
      const { nodes, edges } = view.snapshot
      const node = nodes.find((item) => selectedNodeIds.includes(item.id))
      const edge = edges.find((item) => selectedEdgeIds.includes(item.id))
      const next: Selected = node
        ? { kind: 'node', id: node.id }
        : edge
          ? { kind: 'edge', id: edge.id }
          : null
      reportSelection((previous) =>
        previous?.kind === next?.kind && previous?.id === next?.id
          ? previous
          : next
      )
    }
    const offView = engine.onLifecycle('view:changed', readView)
    const offSource = engine.on('graph:changed', readView)
    const offSelection = engine.onLifecycle('render:after', readSelection)
    readView()
    readSelection()
    return () => {
      table.current = null
      offSelection()
      offView()
      offSource()
      mounted.dispose()
    }
  }, [engine])

  React.useEffect(() => {
    if (!engine || engine !== api.current?.getEngine()) return
    const filters = engine
      .getViewConfiguration()
      .filters.filter((entry) => entry.id !== typeFilter)
    if (types.length !== kinds.length)
      filters.push({
        id: typeFilter,
        kind: 'node-filter',
        predicate: (node) =>
          node.data !== undefined && types.includes(node.data.kind)
      })
    const result = engine.setViewFilters(filters)
    if (!result.ok) setError(String(result.error))
  }, [engine, types])

  const investigationProjection = React.useMemo(
    () =>
      investigation
        ? projectGraphInvestigation(
            investigation,
            investigationSource,
            investigationVisible
          )
        : null,
    [investigation, investigationVisible]
  )
  const selectedNode =
    selected?.kind === 'node'
      ? graph.nodes.find((node) => node.id === selected.id)
      : undefined
  const selectedEdge =
    selected?.kind === 'edge'
      ? graph.edges.find((edge) => edge.id === selected.id)
      : undefined
  const results = graph.nodes.filter((node) =>
    `${node.label} ${node.data!.description}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  )
  const searchActive = query.trim() !== ''
  const resultKey = results.map((node) => node.id).join('\u0000')
  const searchHighlight = React.useMemo(
    () =>
      searchActive
        ? createSearchHighlight(
            graph,
            results.map((node) => node.id)
          )
        : null,
    [graph, searchActive, resultKey]
  )
  const connectionHighlight = React.useMemo(
    () =>
      selected?.kind === 'edge'
        ? createConnectionHighlight(graph, selected.id)
        : null,
    [graph, selected]
  )
  // One canvas emphasis at a time, strongest explicit intent first:
  // investigation > traced path / direct relations > selected connection >
  // component search. A traced path or investigation survives search edits.
  const canvasHighlight =
    embedded && searchHighlight
      ? searchHighlight
      : investigationProjection
        ? createHighlightState({
            highlightedNodeIds: investigationProjection.highlightedNodeIds,
            highlightedEdgeIds: investigationProjection.highlightedEdgeIds,
            source: 'programmatic'
          })
        : highlightResult.status !== 'idle'
          ? highlightResult.highlight
          : (connectionHighlight ??
            searchHighlight ??
            highlightResult.highlight)
  const label = (id: string | number) =>
    sourceGraph.nodes.find((node) => node.id === id)?.label ?? String(id)
  React.useEffect(() => {
    table.current?.setResults(investigationProjection?.rows ?? null)
  }, [engine, investigationProjection])
  React.useEffect(() => {
    if (highlightResult.status === 'idle') return
    const visibleIds = new Set(graph.nodes.map((node) => node.id))
    if (highlightResult.nodeIds.some((id) => !visibleIds.has(id))) {
      setHighlightResult(
        emptyExplorerHighlight(
          'The highlight was cleared because its components are filtered.'
        )
      )
    }
  }, [graph, highlightResult])
  const inspectNode = (id: string | number, focus = false) => {
    setSelected({ kind: 'node', id })
    if (focus) {
      const position = api.current
        ?.getEngine()
        ?.snapshot()
        .nodes.find((node) => node.id === id)?.position
      if (position) api.current?.setViewport({ center: position, zoom: 1.3 })
    }
  }
  // The SDK keeps the camera stable on resize. Follow the panel only while
  // showing the overview, and keep user-positioned nodes across breakpoints.
  const fit = React.useCallback(() => {
    const next = compactServiceMap()
    if (
      layoutName === 'service-map' &&
      next !== compact.current &&
      !dragged.current
    ) {
      compact.current = next
      void api.current
        ?.runLayout({ fitToView: mapFit })
        .catch((cause: unknown) =>
          setError(
            cause instanceof Error ? cause.message : 'Unable to resize graph'
          )
        )
    } else {
      api.current?.fitToView(fitOptions)
    }
    autoFit.current = true
  }, [fitOptions, layoutName])
  React.useEffect(() => {
    if (!engine || !frame.current || layoutName !== 'service-map') return
    const observer = new ResizeObserver(() => {
      if (autoFit.current && engine === api.current?.getEngine()) fit()
    })
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [engine, layoutName, fit])
  const [exportSize, setExportSize] = React.useState<'graph' | 'social'>(
    'graph'
  )
  const [exportStatus, setExportStatus] = React.useState('')
  const [exporting, setExporting] = React.useState(false)
  const exportFramedImage = async () => {
    const renderer = liveRenderer
    if (!renderer || exporting) return
    setExporting(true)
    try {
      const paint = productPaint(),
        mode = productMode(),
        pixelRatio = 2
      // The renderer's own detached export of every visible item, painted with
      // the active product theme; the frame only adds title, legend and source.
      const image = renderer.exportImage({
        type: 'image/png',
        scope: 'graph',
        padding: 24,
        pixelRatio,
        backgroundColor: paint.page,
        maxDimension: 8192,
        maxPixels: 32_000_000
      })
      const shownKinds = kinds.filter((kind) =>
        graph.nodes.some((node) => node.data?.kind === kind)
      )
      const highlighted = highlightResult.nodeIds.length > 0
      const frame = await frameGraphImage({
        image: image.dataUrl,
        pixelRatio,
        title: realWorkspace
          ? 'GraphSpotlight workspace package dependencies'
          : 'Commerce service dependencies',
        subtitle: highlighted
          ? highlightResult.message
          : realWorkspace
            ? 'Arrows point from a declaring package to its dependency.'
            : 'Arrows point from a caller to the component it depends on.',
        legend: [
          ...shownKinds.map((kind) => ({
            label: kind === 'Package' ? 'Workspace package' : kind,
            color: colors[kind],
            shape: 'circle' as const
          })),
          {
            label: realWorkspace ? 'Declared dependency' : 'Dependency',
            color: paint.edge,
            shape: 'arrow' as const
          },
          ...(highlighted
            ? [
                {
                  label: 'Highlighted path',
                  color: paint.path,
                  shape: 'line' as const
                }
              ]
            : [])
        ],
        source: realWorkspace
          ? `${graph.nodes.length} packages, ${graph.edges.length} declared dependencies · GraphSpotlight workspace manifests at ${workspaceDataset.provenance.revision.slice(0, 12)} · Declared ranges, not usage evidence`
          : `${graph.nodes.length} components, ${graph.edges.length} connections · Fictional commerce sample from the GraphSpotlight explorer example`,
        colors: { page: paint.page, text: paint.text, muted: paint.muted },
        ...(exportSize === 'social'
          ? { size: { width: 1200, height: 630 } }
          : {})
      })
      const link = document.createElement('a')
      link.href = frame.dataUrl
      link.download = `graphspotlight-${realWorkspace ? 'workspace' : 'commerce'}-dependencies${exportSize === 'social' ? '-social' : ''}.png`
      link.click()
      const omitted = image.omittedLayerIds?.length
        ? ` Not included: ${image.omittedLayerIds.join(', ')}.`
        : ''
      setExportStatus(
        `Exported ${frame.width}×${frame.height} PNG in the ${mode} theme with title, legend and source.${frame.graphScale < 1 ? ` Graph reduced to ${Math.round(frame.graphScale * 100)} % to fit.` : ''}${omitted} The live view was not changed.`
      )
    } catch (cause) {
      setExportStatus(
        `Image export failed. ${cause instanceof Error ? cause.message : 'Unknown error.'} The live view was not changed.`
      )
    } finally {
      setExporting(false)
    }
  }
  const reset = () => {
    api.current?.clearPositionMemory()
    setQuery('')
    setTypes(kinds)
    setSelected(null)
    table.current?.clearFilter()
    autoFit.current = true
    dragged.current = false
    compact.current = compactServiceMap()
    setLayoutName(defaultLayout)
    setPathEndpoints(initialPath)
    setHighlightResult(emptyExplorerHighlight())
    setInvestigation(null)
    setError('')
    requestAnimationFrame(() => {
      void api.current
        ?.runLayout({ fitToView: realWorkspace ? standardFit : mapFit })
        .then(() => setZoom(api.current?.getViewport()?.zoom ?? 1))
        .catch((cause: unknown) =>
          setError(
            cause instanceof Error ? cause.message : 'Unable to reset graph'
          )
        )
    })
  }
  const recoverComponents = () => {
    reset()
    focusAndReveal(searchField.current)
  }
  const changeZoom = (factor: number) => {
    const viewport = api.current?.getViewport()
    if (viewport)
      api.current?.setViewport(
        zoomAt(
          viewport,
          { x: viewport.width / 2, y: viewport.height / 2 },
          viewport.zoom * factor
        )
      )
  }
  const moveView = (x: number, y: number) => {
    const viewport = api.current?.getViewport()
    if (viewport) api.current?.setViewport(panBy(viewport, { x, y }))
  }
  const connections = selectedNode
    ? sourceGraph.edges!.filter(
        (edge) =>
          edge.source === selectedNode.id || edge.target === selectedNode.id
      )
    : []
  const choosePath = (endpoints: typeof pathEndpoints) => {
    setPathEndpoints(endpoints)
    if (embedded) tracePath(endpoints)
  }
  const tracePath = ({ source, target } = pathEndpoints) => {
    setInvestigation(null)
    setHighlightResult(
      createDirectedPathHighlight(
        investigationSource,
        investigationVisible,
        source,
        target
      )
    )
  }
  const focusComponent = (id: string | number | null) => {
    const active = api.current?.getEngine()
    if (active)
      active.setInteractionState({
        ...active.getInteractionState(),
        focusedNodeId: id
      })
  }
  React.useEffect(() => {
    if (embedded && engine) tracePath()
  }, [engine])
  const highlightNeighborhood = () => {
    setInvestigation(null)
    if (selectedNode) {
      setHighlightResult(
        createDirectNeighborhoodHighlight(investigationVisible, selectedNode.id)
      )
    }
  }

  return (
    <main className="explorer">
      <header className="explorer-header" data-embed-hide>
        <div>
          <h1>Explore service dependencies</h1>
          <p className="muted">
            {realWorkspace
              ? 'Explore GraphSpotlight packages. Arrows point to the dependencies each package declares.'
              : 'Select a service to see its callers and trace dependencies.'}
          </p>
        </div>
        <nav aria-label="Showcase datasets">
          <a
            href={'?dataset=workspace' + datasetView}
            aria-current={realWorkspace ? 'page' : undefined}
          >
            Real workspace showcase
          </a>
          <a
            href={'?dataset=commerce' + datasetView}
            aria-current={!realWorkspace ? 'page' : undefined}
          >
            Fictional commerce
          </a>
        </nav>
      </header>
      <section className="journey-entry" aria-label="Continue exploring">
        <a href="../../vanilla/dependency-flow/index.html">
          Open the sample investigation journey
        </a>
        {' · its own SAMPLE dataset · '}
        <a href="../../docs/getting-started/">Build your first graph</a>
      </section>
      {realWorkspace && (
        <details
          className="panel dataset-provenance"
          aria-label="Dataset provenance"
        >
          <summary>
            <strong>
              {workspaceDataset.packages.length} actual packages ·{' '}
              {workspaceDataset.dependencies.length} declared dependencies · MIT
            </strong>{' '}
            · Sources and license
          </summary>
          <p>
            Source revision <code>{workspaceDataset.provenance.revision}</code>.{' '}
            {workspaceDataset.provenance.access}
          </p>
          <p>{workspaceDataset.provenance.scope}</p>
          <p>
            Search for @graphspotlight/react and inspect its engine dependency.
            Choose Hierarchical to follow the dependency chain, then Reset view
            to return.
          </p>
          <p>
            <a href="../../docs/api/reference/modules/_graphspotlight_react.html">
              React Graph API
            </a>
            {' · '}
            <a href="../../docs/api/reference/functions/_graphspotlight_analytics.investigateGraph.html">
              Public analysis APIs
            </a>
            {' · '}
            <a href="../../docs/api/reference/functions/_graphspotlight_layouts.createHierarchicalLayout.html">
              Layout APIs
            </a>
            {' · '}
            <a href="../../source/examples/react/explorer/src/main.tsx.html">
              Selection and explorer source
            </a>
            {' · '}
            <a href="../../docs/guides/dependency-explorer.html#real-workspace-provenance">
              App-owned manifest mapping
            </a>
          </p>
        </details>
      )}
      <div className="workspace">
        <aside
          className="panel browse"
          aria-label="Find components"
          data-embed-hide
        >
          <h2>Components</h2>
          <fieldset>
            <legend>Show types</legend>
            {kinds.map((kind) => (
              <label className="type-option" key={kind}>
                <input
                  type="checkbox"
                  checked={types.includes(kind)}
                  onChange={(event) =>
                    setTypes(
                      event.target.checked
                        ? [...types, kind]
                        : types.filter((type) => type !== kind)
                    )
                  }
                />
                <span
                  className="swatch"
                  style={{
                    background: (colorMode === 'dark' ? darkColors : colors)[
                      kind
                    ]
                  }}
                />
                {kind}
              </label>
            ))}
          </fieldset>
          <p className="muted" role="status" id="result-count">
            {results.length} matching components
            {searchHighlight &&
              (canvasHighlight === searchHighlight
                ? ' · highlighted in the graph'
                : canvasHighlight === connectionHighlight
                  ? ' · the graph shows the selected connection'
                  : ' · clear the highlight to see them in the graph')}
          </p>
          {results.length === 0 && (
            <div className="empty">
              <p>No matching components.</p>
              <button onClick={recoverComponents}>
                Clear search and filters
              </button>
            </div>
          )}
          <ul className="component-list" aria-label="Matching components">
            {results.map((node) => (
              <li key={node.id}>
                <button
                  aria-pressed={selectedNode?.id === node.id}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible'))
                      focusComponent(node.id)
                  }}
                  onBlur={() => focusComponent(null)}
                  onClick={() => inspectNode(node.id, true)}
                >
                  <span>
                    {node.label?.startsWith(packageScope) ? (
                      <>
                        <span className="package-scope">{packageScope}</span>
                        <wbr />
                        {node.label.slice(packageScope.length)}
                      </>
                    ) : (
                      node.label
                    )}
                  </span>
                  <small>{node.data!.kind}</small>
                </button>
              </li>
            ))}
          </ul>
          {selectedNode && (
            <a className="compact-inspector-link" href="#selection-details">
              View {selectedNode.label} details
            </a>
          )}
        </aside>
        <section
          className="canvas-panel"
          id="graph-exploration"
          aria-label="Graph exploration"
          tabIndex={-1}
        >
          <div className="component-search">
            <label htmlFor="search">Find a component</label>
            <input
              ref={searchField}
              id="search"
              type="search"
              placeholder={
                realWorkspace ? 'Try @graphspotlight/react…' : 'Try Orders…'
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="toolbar">
            <label data-embed-hide>
              Layout{' '}
              <select
                aria-label="Layout"
                value={layoutName}
                onChange={(event) => {
                  autoFit.current = true
                  dragged.current = false
                  setLayoutName(event.target.value)
                }}
              >
                {!realWorkspace && (
                  <option value="service-map">Service map</option>
                )}
                <option value="force">Force</option>
                <option value="hierarchical">Hierarchical</option>
                <option value="circular">Circular</option>
                <option value="grid">Grid</option>
              </select>
            </label>
            <details className="path-tools" open={embedded || undefined}>
              <summary ref={traceControl} data-embed-hide>
                Trace a path
              </summary>
              <div className="path-tools-popover">
                <label>
                  From
                  <select
                    aria-label="Path source"
                    value={pathEndpoints.source}
                    onChange={(event) =>
                      choosePath({
                        ...pathEndpoints,
                        source: event.target.value
                      })
                    }
                  >
                    {sourceGraph.nodes.map((node) => (
                      <option key={node.id} value={String(node.id)}>
                        {node.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  To
                  <select
                    aria-label="Path target"
                    value={pathEndpoints.target}
                    onChange={(event) =>
                      choosePath({
                        ...pathEndpoints,
                        target: event.target.value
                      })
                    }
                  >
                    {sourceGraph.nodes.map((node) => (
                      <option key={node.id} value={String(node.id)}>
                        {node.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="primary"
                  data-embed-hide
                  onClick={() => tracePath()}
                >
                  Show directed path
                </button>
              </div>
            </details>
            <div className="view-controls" data-embed-hide>
              <button onClick={() => changeZoom(1.2)} aria-label="Zoom in">
                +
              </button>
              <output aria-label="Zoom level">{Math.round(zoom * 100)}%</output>
              <button onClick={() => changeZoom(1 / 1.2)} aria-label="Zoom out">
                −
              </button>
              <button onClick={fit}>Fit graph</button>
              <button onClick={reset}>Reset view</button>
            </div>
          </div>
          {error && (
            <div className="graph-error" role="alert">
              <div className="graph-error-text">
                <p className="graph-error-title">
                  {graphReady
                    ? 'The graph could not be updated'
                    : 'The graph could not be displayed'}
                </p>
                <p className="graph-error-detail">{error}</p>
                <p className="graph-error-hint">
                  {graphReady ? (
                    'The last valid graph stays visible. Reset the view to rerun the layout with all components.'
                  ) : (
                    <>
                      Reload the page or try another browser. The{' '}
                      <a href="/docs/guides/dependency-explorer.html">guide</a>{' '}
                      walks through the same example without the live graph.
                    </>
                  )}
                </p>
              </div>
              <div className="graph-error-actions">
                {graphReady && (
                  <button className="graph-error-reset" onClick={reset}>
                    Reset view
                  </button>
                )}
                <button className="text-button" onClick={() => setError('')}>
                  Dismiss
                </button>
              </div>
            </div>
          )}
          <div
            ref={frame}
            className="graph-frame"
            onKeyDown={(event) => {
              if (
                event.target instanceof HTMLElement &&
                event.target.closest('button,input,select,a')
              )
                return
              const directions: Record<string, [number, number]> = {
                ArrowLeft: [50, 0],
                ArrowRight: [-50, 0],
                ArrowUp: [0, 50],
                ArrowDown: [0, -50]
              }
              if (directions[event.key]) {
                event.preventDefault()
                moveView(...directions[event.key])
              }
              if (event.key === 'Escape') setSelected(null)
            }}
          >
            <Graph<ComponentData, ConnectionData>
              ref={api}
              graph={sourceGraph}
              // The component list and the arrow keys of the frame do this job.
              itemList={false}
              tabIndex={0}
              graphUpdatePolicy="preserve"
              layout={layout}
              rendererFactory={rendererFactory}
              theme={graphTheme}
              interactionStyles={interactionStyles}
              highlight={canvasHighlight}
              fitToViewOnLayout={fitOptions}
              className={
                layoutName === 'service-map'
                  ? 'graph-surface service-map'
                  : 'graph-surface'
              }
              ariaLabel={`${realWorkspace ? 'Workspace package' : 'Commerce'} dependencies. Drag to pan, scroll to zoom, or use the component list. Arrow keys pan the view.`}
              onReady={(ref) => {
                compact.current = compactServiceMap()
                setEngine(ref.getEngine())
              }}
              onNodeClick={({ nodeId }) =>
                table.current?.focus({ type: 'node', nodeId })
              }
              onEdgeClick={({ edgeId }) =>
                table.current?.focus({ type: 'edge', edgeId })
              }
              onNodeDrag={() => {
                dragged.current = true
              }}
              onViewportChange={(viewport, source) => {
                if (source !== 'layout') autoFit.current = false
                setZoom(viewport.zoom)
              }}
              onError={(cause) =>
                setError(
                  cause instanceof Error
                    ? cause.message
                    : 'Unable to update graph'
                )
              }
            />
            {layoutPending && !error && graph.nodes.length > 0 && (
              <div
                className={graphReady ? 'graph-busy' : 'graph-loading'}
                role="status"
              >
                <span className="graph-spinner" aria-hidden="true" />
                <span>
                  {graphReady
                    ? 'Updating layout…'
                    : `Arranging ${graph.nodes.length} components…`}
                </span>
              </div>
            )}
            {graph.nodes.length === 0 && (
              <div className="graph-empty">
                <p>All component types are hidden.</p>
                <button onClick={recoverComponents}>Show all components</button>
              </div>
            )}
          </div>
          <div
            className="export-controls"
            data-embed-hide
            role="group"
            aria-label="Image export"
          >
            <label>
              Image size
              <select
                value={exportSize}
                onChange={(event) =>
                  setExportSize(event.target.value as 'graph' | 'social')
                }
              >
                <option value="graph">Whole graph</option>
                <option value="social">Social card 1200×630</option>
              </select>
            </label>
            <button
              id="export-framed-image"
              disabled={exporting}
              onClick={() => void exportFramedImage()}
            >
              Export image with legend (PNG)
            </button>
            <output id="export-framed-status" aria-live="polite">
              {exportStatus}
            </output>
          </div>
          <footer className="canvas-footer" data-embed-hide>
            <span>
              {graph.nodes.length} components · {graph.edges.length} connections
            </span>
            <span>
              {realWorkspace
                ? 'Declared package → dependency · Inspect manifest sections'
                : 'Drag to pan · Scroll to zoom · Inspect connections for protocols'}
            </span>
          </footer>
          <div className="highlight-result" aria-live="polite">
            <span data-embed-hide>{highlightResult.message}</span>
            {highlightResult.nodeIds.length > 0 && (
              <ol
                className={
                  highlightResult.status === 'path'
                    ? 'path-endpoints'
                    : undefined
                }
                aria-label="Highlighted component order"
              >
                {highlightResult.nodeIds.map((id) => (
                  <li key={id}>{label(id)}</li>
                ))}
              </ol>
            )}
            {highlightResult.status !== 'idle' && (
              <button
                className="text-button"
                data-embed-hide
                onClick={() => {
                  setHighlightResult(emptyExplorerHighlight())
                  focusAndReveal(traceControl.current)
                }}
              >
                Clear highlight
              </button>
            )}
          </div>
          {(selectedNode || selectedEdge) && (
            <a
              className="compact-inspector-link canvas-inspector-link"
              data-embed-hide
              href="#selection-details"
            >
              View selection details
            </a>
          )}
          <ExplorerInvestigations
            source={investigationSource}
            visible={investigationVisible}
            endpoints={pathEndpoints}
            projection={investigationProjection}
            onResult={setInvestigation}
            onActivate={(target) =>
              setSelected({ kind: target.type, id: sourceId(target) })
            }
          />
        </section>
        <aside
          className="panel details"
          data-embed-hide
          ref={detailsRegion}
          id="selection-details"
          aria-label="Selection details"
          tabIndex={-1}
        >
          <a className="compact-inspector-link" href="#graph-exploration">
            Back to graph
          </a>
          <p className="eyebrow">Inspect</p>
          {!selectedNode && !selectedEdge && (
            <>
              <h2>Follow a dependency</h2>
              <p>
                {realWorkspace
                  ? 'Select a package or declared dependency to inspect it.'
                  : 'Start with Orders and trace where it sends payment authorization requests.'}
              </p>
              <button
                className="primary"
                disabled={!graph.nodes.some((node) => node.id === entryNode)}
                onClick={() => inspectNode(entryNode, true)}
              >
                {realWorkspace
                  ? 'Explore @graphspotlight/react'
                  : 'Explore Orders'}
              </button>
              <p className="muted">
                {realWorkspace
                  ? 'Arrows show declared dependencies, not runtime usage or health. Colors and layout are app-owned presentation.'
                  : 'Arrows point from a caller or producer to its dependency or consumer. All data is illustrative.'}
              </p>
            </>
          )}
          {selectedNode && (
            <>
              <h2>{selectedNode.label}</h2>
              <p className="badge">{selectedNode.data!.kind}</p>
              <p>{selectedNode.data!.description}</p>
              <dl>
                {selectedNode.data!.version && (
                  <>
                    <dt>Version</dt>
                    <dd>{selectedNode.data!.version}</dd>
                    <dt>License</dt>
                    <dd>{selectedNode.data!.license}</dd>
                    <dt>Source manifest</dt>
                    <dd>
                      <a href={manifestUrl(selectedNode.data!.manifestPath!)}>
                        {selectedNode.data!.manifestPath}
                      </a>
                    </dd>
                  </>
                )}
                <dt>Owner</dt>
                <dd>{selectedNode.data!.owner}</dd>
              </dl>
              {!realWorkspace && selectedNode.id === 'orders' && (
                <button
                  className="primary dependency-action"
                  disabled={!graph.nodes.some((node) => node.id === 'payments')}
                  onClick={() => {
                    const endpoints = { source: 'orders', target: 'payments' }
                    setPathEndpoints(endpoints)
                    tracePath(endpoints)
                  }}
                >
                  Trace Orders → Payments
                </button>
              )}
              <button onClick={() => inspectNode(selectedNode.id, true)}>
                Center component
              </button>
              <button onClick={highlightNeighborhood}>
                Highlight direct relations
              </button>
              <h3>Direct connections</h3>
              <ul className="connection-list">
                {connections.map((edge) => {
                  const outgoing = edge.source === selectedNode.id
                  const other = outgoing ? edge.target : edge.source
                  const visible = graph.edges.some(
                    (item) => item.id === edge.id
                  )
                  return (
                    <li key={edge.id}>
                      <span className="muted">
                        {outgoing
                          ? realWorkspace
                            ? 'Declares dependency'
                            : 'Depends on / sends to'
                          : realWorkspace
                            ? 'Declared by'
                            : 'Called by / receives from'}
                      </span>
                      <button
                        disabled={!visible}
                        onClick={() => inspectNode(other, true)}
                      >
                        {label(other)}
                        {!visible && ' (filtered)'}
                      </button>
                      <button
                        className="text-button"
                        disabled={!visible}
                        onClick={() =>
                          setSelected({ kind: 'edge', id: String(edge.id) })
                        }
                      >
                        Inspect connection to {label(other)}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {selectedEdge && (
            <>
              <h2>Connection</h2>
              <p className="connection-title">
                {label(selectedEdge.source)} → {label(selectedEdge.target)}
              </p>
              <p>{selectedEdge.data!.purpose}</p>
              <dl>
                <dt>{realWorkspace ? 'Manifest section' : 'Protocol'}</dt>
                <dd>{selectedEdge.data!.protocol}</dd>
                {selectedEdge.data!.range && (
                  <>
                    <dt>Declared range</dt>
                    <dd>{selectedEdge.data!.range}</dd>
                    <dt>Source manifest</dt>
                    <dd>
                      <a href={manifestUrl(selectedEdge.data!.manifestPath!)}>
                        {selectedEdge.data!.manifestPath}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
              <div className="endpoint-actions">
                <button onClick={() => inspectNode(selectedEdge.source, true)}>
                  Inspect {label(selectedEdge.source)}
                </button>
                <button onClick={() => inspectNode(selectedEdge.target, true)}>
                  Inspect {label(selectedEdge.target)}
                </button>
              </div>
            </>
          )}
          {(selectedNode || selectedEdge) && (
            <button
              className="clear"
              onClick={() => {
                pendingDetailsFocus.current = true
                setSelected(null)
              }}
            >
              Clear selection
            </button>
          )}
        </aside>
      </div>
      <div ref={tableSlot} />
      <section
        className="connections-accessible"
        aria-label="All visible connections"
      >
        <details>
          <summary>Browse all {graph.edges.length} visible connections</summary>
          <ul>
            {graph.edges.map((edge) => (
              <li key={edge.id}>
                <button
                  onClick={() =>
                    setSelected({ kind: 'edge', id: String(edge.id) })
                  }
                >
                  {label(edge.source)} → {label(edge.target)}
                </button>
              </li>
            ))}
          </ul>
        </details>
      </section>
    </main>
  )
}
createRoot(document.querySelector('#root')!).render(<App />)

/**
 * Move focus and make sure the target is on screen. WebKit drops its pending
 * focus scroll when the activating control unmounts in the same update, which
 * left recovered focus far above the viewport on narrow screens.
 */
function focusAndReveal(element: HTMLElement | null): void {
  if (element === null) return
  element.focus()
  requestAnimationFrame(() => {
    if (document.activeElement === element)
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}
