import type { RawEdge } from '@graphspotlight/core'
import {
  installGraphExtension,
  type GraphEngineFitOptions
} from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import {
  createForceLayout,
  createHierarchicalLayout,
  createRadialLayout
} from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref
} from 'react'
import { colorMode, watchColorMode } from '../../../shared/product-appearance'
import {
  createKnowledgeRenderer,
  darkInteraction,
  darkTheme,
  lightInteraction,
  lightTheme,
  NODE_RADIUS,
  utilizationPipes
} from './graphStyle'
import { kindStyle } from './kinds'
import type { RelationData } from './neo4j/toGraph'
import {
  importance,
  type FoundPath,
  type ViewNodeData,
  type VisibleGraph
} from './visibleGraph'

export type Selection = { type: 'node' | 'edge'; id: string } | null

/** How the nodes are arranged. Rings need a node for the center. */
export type Arrangement =
  { type: 'free' } | { type: 'levels' } | { type: 'rings'; center: string }

export interface MenuRequest {
  target: Selection
  /** Position in the browser window. */
  x: number
  y: number
}

export interface GraphViewHandle {
  fit(): void
  focus(): void
  /** The whole visible graph as a PNG data URL. */
  toImage(): string | undefined
}

export interface GraphViewProps {
  handle: Ref<GraphViewHandle>
  graph: VisibleGraph
  /** Changes whenever the nodes should be arranged again. */
  arrangeKey: string
  arrangement: Arrangement
  selection: Selection
  path: FoundPath | null
  showUtilization: boolean
  sizeByImportance: boolean
  onSelect(selection: Selection): void
  onExpand(id: string): void
  onMenu(request: MenuRequest): void
}

const freeLayout = createForceLayout({
  linkDistance: 145,
  chargeStrength: -900,
  centerStrength: 0.06,
  collisionRadius: 48,
  iterations: 200
})
const levelsLayout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 210,
  nodeSpacing: 70
})
const fit: GraphEngineFitOptions = { padding: 32, extent: 'rendered' }
// Without an upper limit, fitting a handful of nodes would draw them huge.
const START_VIEWPORT = { maxZoom: 1.5 }
const NO_EDGES: ReadonlySet<string> = new Set()

export function GraphView(props: GraphViewProps) {
  const { graph, arrangement, selection, path, showUtilization } = props
  const view = useRef<GraphRef<ViewNodeData, RelationData>>(null)
  const renderer = useRef<CanvasGraphRenderer<
    ViewNodeData,
    RelationData
  > | null>(null)
  // <Graph> calls this again when the theme changes, so keep the latest one.
  const [rendererFactory] = useState(
    () => () => (renderer.current = createKnowledgeRenderer())
  )
  const dark = useDarkMode()
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const wide = useMedia('(min-width: 1181px)')
  const pathEdges = useMemo(
    () => (path ? new Set(path.edges) : NO_EDGES),
    [path]
  )

  const styled = useMemo(
    () => withStyles(graph, props, pathEdges),
    [graph, selection, pathEdges, showUtilization, props.sizeByImportance]
  )

  useImperativeHandle(props.handle, () => ({
    fit: () => view.current?.fitToView(fit),
    focus: () => document.querySelector<HTMLElement>('.graph')?.focus(),
    toImage: () =>
      renderer.current?.exportImage({
        scope: 'graph',
        pixelRatio: 2,
        padding: 32,
        backgroundColor: (dark ? darkTheme : lightTheme).backgroundColor!
      }).dataUrl
  }))

  useEffect(() => {
    renderer.current?.setVisuals(
      showUtilization ? { edge: utilizationPipes(pathEdges, dark) } : {}
    )
  }, [showUtilization, pathEdges, dark])

  // Moving dots show which way each relationship on the path points.
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine) return
    renderer.current?.setEdgeFlow({
      enabled: pathEdges.size > 0,
      activeEdgeIds: [...pathEdges],
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      }),
      dotRadius: 3,
      dotColor: dark ? '#ffffff' : '#101932'
    })
  }, [pathEdges, dark])

  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine || !renderer.current || !wide) return
    const minimap = installGraphExtension(
      engine,
      createMinimapPlugin({
        renderer: renderer.current,
        label: 'Overview',
        corner: 'bottom-left',
        width: 170,
        height: 110,
        appearance: {
          nodeMode: 'graph',
          palette: dark ? darkMinimap : lightMinimap
        }
      })
    )
    return () => minimap.dispose()
  }, [dark, wide])

  // Arrange again when nodes were loaded, but not when a filter hides some.
  // Known nodes start from where they are, so the picture stays recognizable.
  const isEmpty = graph.nodes.length === 0
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine || isEmpty) return
    const snapshot = engine.viewSnapshot()
    const layout =
      arrangement.type === 'levels'
        ? levelsLayout
        : arrangement.type === 'rings' &&
            snapshot.nodes.some(({ id }) => id === arrangement.center)
          ? createRadialLayout({
              rootId: arrangement.center,
              ringGap: 150,
              nodeGap: 60
            })
          : freeLayout
    const animation = engine.animateLayoutResult(layout.run(snapshot), {
      durationMs: 450,
      reducedMotion,
      fitToView: fit
    })
    return () => animation.cancel()
  }, [props.arrangeKey, arrangement, isEmpty, reducedMotion])

  // Bring a node into view when it was selected in a panel.
  useEffect(() => {
    const engine = view.current?.getEngine()
    if (!engine || selection?.type !== 'node') return
    const node = engine.snapshot().nodes.find(({ id }) => id === selection.id)
    if (!node?.position) return
    const viewport = engine.getViewport()
    const { x, y } = worldToScreen(viewport, node.position)
    if (x > 30 && y > 30 && x < viewport.width - 30 && y < viewport.height - 30)
      return
    const animation = engine.animateViewport(
      { center: node.position },
      { durationMs: 300, reducedMotion }
    )
    return () => animation.cancel()
  }, [selection, reducedMotion])

  const highlight = useMemo(
    () => highlightFor(graph, selection, path),
    [graph, selection, path]
  )
  const selected = useMemo(
    () => ({
      selectedNodeIds: selection?.type === 'node' ? [selection.id] : [],
      selectedEdgeIds: selection?.type === 'edge' ? [selection.id] : []
    }),
    [selection]
  )
  const openMenu = (target: Selection, point: { x: number; y: number }) => {
    const bounds = document.querySelector('.graph')!.getBoundingClientRect()
    props.onMenu({ target, x: bounds.left + point.x, y: bounds.top + point.y })
  }

  return (
    <div
      className="graph-surface"
      onDoubleClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        const hit = view.current?.getEngine()?.pick({
          x: event.clientX - bounds.left,
          y: event.clientY - bounds.top
        })
        if (hit?.type === 'node') props.onExpand(String(hit.nodeId))
      }}
    >
      <Graph
        ref={view}
        className="graph"
        role="group"
        graph={styled}
        // The effect above arranges the nodes.
        layout={null}
        graphUpdatePolicy="preserve"
        rendererFactory={rendererFactory}
        theme={dark ? darkTheme : lightTheme}
        interactionStyles={dark ? darkInteraction : lightInteraction}
        defaultViewport={START_VIEWPORT}
        highlight={highlight}
        selection={selected}
        onSelectionChange={({
          selectedNodeIds: [node],
          selectedEdgeIds: [edge]
        }) => {
          if (node !== undefined)
            props.onSelect({ type: 'node', id: String(node) })
          else if (edge !== undefined)
            props.onSelect({ type: 'edge', id: String(edge) })
          else props.onSelect(null)
        }}
        onContextMenu={(event) => {
          event.nativeEvent.preventDefault()
          // The keyboard means the selected item, wherever it was last clicked.
          if (event.trigger === 'keyboard' && selection?.type === 'node') {
            const engine = view.current!.getEngine()!
            const node = engine
              .viewSnapshot()
              .nodes.find(({ id }) => id === selection.id)
            if (node?.position)
              return openMenu(
                selection,
                worldToScreen(engine.getViewport(), node.position)
              )
          }
          openMenu(
            event.type === 'node:context-menu'
              ? { type: 'node', id: String(event.nodeId) }
              : event.type === 'edge:context-menu'
                ? { type: 'edge', id: String(event.edgeId) }
                : null,
            event.screenPoint
          )
        }}
        onLongPress={({ target, screenPoint }) =>
          openMenu(
            target?.type === 'node'
              ? { type: 'node', id: String(target.nodeId) }
              : target?.type === 'edge'
                ? { type: 'edge', id: String(target.edgeId) }
                : null,
            screenPoint
          )
        }
        ariaLabel={`Knowledge graph with ${graph.nodes.length} nodes and ${graph.edges.length} relationships`}
      />
    </div>
  )
}

function withStyles(
  graph: VisibleGraph,
  props: Pick<
    GraphViewProps,
    'selection' | 'showUtilization' | 'sizeByImportance'
  >,
  pathEdges: ReadonlySet<string>
) {
  const scores = props.sizeByImportance ? importance(graph) : null
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: kindStyle(node.data.kind).color,
          radius: scores
            ? 14 + 24 * Math.sqrt(scores.get(String(node.id)) ?? 0)
            : NODE_RADIUS
        }
      }
    })),
    edges: graph.edges.map((edge) => {
      const { utilization } = edge.data
      const onPath = pathEdges.has(String(edge.id))
      const asPipe = props.showUtilization && utilization !== undefined
      return {
        ...edge,
        label: asPipe ? `${edge.label} ${utilization} %` : edge.label!,
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            // Naming every relationship at once would be hard to read.
            label: {
              visible: onPath || asPipe || touches(edge, props.selection),
              fontWeight: '500'
            }
          }
        }
      }
    })
  }
}

function touches({ id, source, target }: RawEdge, selection: Selection) {
  if (selection?.type === 'edge') return id === selection.id
  return source === selection?.id || target === selection?.id
}

/** The found path, or else the selected item with everything attached to it. */
function highlightFor(
  { edges }: VisibleGraph,
  selection: Selection,
  path: FoundPath | null
) {
  if (path)
    return { highlightedNodeIds: path.nodes, highlightedEdgeIds: path.edges }
  if (!selection) return { highlightedNodeIds: [], highlightedEdgeIds: [] }
  const attached = edges.filter((edge) => touches(edge, selection))
  const nodes = attached.flatMap(({ source, target }) => [source, target])
  if (selection.type === 'node') nodes.push(selection.id)
  return {
    highlightedNodeIds: [...new Set(nodes)],
    highlightedEdgeIds: attached.map(({ id }) => id!)
  }
}

const lightMinimap = {
  panelBackground: '#ffffff',
  panelText: '#52607a',
  panelBorder: '#dce2ef',
  buttonBackground: '#ffffff',
  buttonText: '#101932',
  buttonBorder: '#dce2ef',
  background: '#f8faff',
  edgeStroke: '#b3bdd1',
  viewportFill: 'rgba(50, 79, 229, 0.08)',
  viewportStroke: '#324fe5'
}
const darkMinimap = {
  panelBackground: '#131e34',
  panelText: '#b6c1d2',
  panelBorder: '#26344d',
  buttonBackground: '#131e34',
  buttonText: '#f1f5fb',
  buttonBorder: '#26344d',
  background: '#10182b',
  edgeStroke: '#4a5872',
  viewportFill: 'rgba(157, 176, 255, 0.14)',
  viewportStroke: '#9bb2ff'
}

/** Follows the light and dark switch of the page. */
function useDarkMode(): boolean {
  const root = document.documentElement
  return useSyncExternalStore(
    (changed) => watchColorMode(root, changed),
    () => colorMode(root) === 'dark'
  )
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => matchMedia(query).matches
  )
}
