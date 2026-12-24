import { createGraphStore } from '@graphspotlight/core'
import type {
  GraphEngineFitOptions,
  GraphStyleRules
} from '@graphspotlight/engine'
import type { GraphLayout, LayoutResult } from '@graphspotlight/layouts'
import { createBrowserWorkerForceLayout } from '@graphspotlight/layouts/browser'
import { Graph, type GraphRef } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type InteractionStyleInput
} from '@graphspotlight/renderer'
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref
} from 'react'
import { useMedia } from './hooks'
import type { DataEdge, Fields } from './parse'
import {
  countConnections,
  createLayout,
  LABELS,
  nodeStyle,
  type Graph as GraphData,
  type Presentation
} from './presentation'

export type Selection = { type: 'node' | 'edge'; id: string } | null

export interface StageHandle {
  fit(): void
  /** Forgets dragged positions and arranges the graph like the first time. */
  arrange(): void
  toImage(): string | undefined
}

// Room for the buttons above the graph and the legend below it.
const fit: GraphEngineFitOptions = {
  extent: 'rendered',
  maxZoom: 1.4,
  padding: { top: 72, right: 20, bottom: 52, left: 20 }
}

const createRenderer = () =>
  new CanvasGraphRenderer<Fields, Fields>({ labels: LABELS })

// Layouts of larger graphs would block typing.
const WORKER_NODES = 250

export function GraphStage({
  handle,
  graph,
  source,
  edges,
  view,
  dark,
  title,
  selection,
  highlightValue,
  onSelect,
  onReady
}: {
  handle: Ref<StageHandle>
  graph: GraphData
  /** Changes with the text, but not when only results are added to nodes. */
  source: object
  edges: readonly DataEdge[]
  view: Presentation
  dark: boolean
  title: string
  selection: Selection
  /** A value of the color field whose nodes stand out. */
  highlightValue: string | null
  onSelect(selection: Selection): void
  onReady(view: GraphRef<Fields, Fields>): void
}) {
  const ref = useRef<GraphRef<Fields, Fields>>(null)
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const [run, setRun] = useState(0)
  const arranged = useRef<{
    ids: Set<string>
    run: number
    layout: string
    source: object
  } | null>(null)
  const settled = useRef(false)
  const layoutKey = JSON.stringify(view.layout)
  // A new theme rebuilds the view, so it only carries what depends on the mode.
  // Everything else is in the style rules, which change in place.
  const { backgroundColor } = view.theme
  const theme = useMemo(() => ({ backgroundColor }), [backgroundColor])

  useImperativeHandle(handle, () => ({
    fit: () => ref.current?.fitToView(fit),
    arrange: () => setRun((count) => count + 1),
    toImage: () =>
      ref.current?.exportImage({ scope: 'graph', pixelRatio: 2, padding: 32 })
        ?.dataUrl
  }))

  useEffect(() => {
    const engine = ref.current?.getEngine()
    if (!engine || graph.nodes.length === 0) return
    const before = arranged.current
    if (
      settled.current &&
      before?.source === source &&
      before.run === run &&
      before.layout === layoutKey
    )
      return
    settled.current = false
    const ids = new Set(graph.nodes.map(({ id }) => String(id)))
    const known = before
      ? [...ids].filter((id) => before.ids.has(id)).length
      : 0
    // After a small edit the nodes start from where they are, so that the
    // picture stays recognizable. Everything else starts fresh, like the code.
    const isEdit =
      before !== null &&
      before.run === run &&
      before.layout === layoutKey &&
      view.layout.factory === 'createForceLayout' &&
      known * 2 > ids.size
    const snapshot = isEdit
      ? engine.viewSnapshot()
      : createGraphStore<Fields, Fields>(graph).snapshot()

    const worker =
      view.layout.factory === 'createForceLayout' && ids.size > WORKER_NODES
        ? createBrowserWorkerForceLayout<Fields, Fields>(view.layout.options)
        : null
    const layout: GraphLayout<Fields, Fields> = worker ?? createLayout(view)
    let stop = () => {}
    let current = true
    const show = (result: LayoutResult) => {
      if (!current) return
      arranged.current = { ids, run, layout: layoutKey, source }
      const animation = engine.animateLayoutResult(result, {
        durationMs: before && ids.size <= 600 ? 420 : 0,
        reducedMotion,
        fitToView: fit
      })
      stop = () => animation.cancel()
      void animation.finished.then(({ status }) => {
        if (current) settled.current = status === 'completed'
      })
    }
    const result = layout.run(snapshot)
    // A newer layout replaces this one, so its failure no longer matters.
    if (result instanceof Promise) result.then(show, () => {})
    else show(result as LayoutResult)
    return () => {
      current = false
      stop()
      worker?.dispose()
    }
  }, [graph, layoutKey, run, reducedMotion])

  // The space for the graph changes with the panel and the phone's rotation.
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0
    let first = true
    const observer = new ResizeObserver(() => {
      if (first) return void (first = false)
      clearTimeout(timer)
      timer = window.setTimeout(() => ref.current?.fitToView(fit), 120)
    })
    observer.observe(host.current!)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  const styleKey = JSON.stringify([view.theme, view.colors, view.size])
  const styleRules = useMemo<GraphStyleRules<Fields, Fields>>(() => {
    const connections = countConnections(edges)
    return {
      nodes: [
        {
          id: 'data',
          appearance: (node) => ({
            node: {
              ...view.theme.node,
              ...nodeStyle(view, node, connections.get(String(node.id)) ?? 0)
            },
            label: view.theme.label
          })
        }
      ],
      edges: [
        {
          id: 'look',
          appearance: { edge: view.theme.edge, label: view.theme.label }
        }
      ]
    }
  }, [edges, styleKey])

  const highlight = useMemo(
    () => highlightFor(graph, view, selection, highlightValue),
    [graph, selection, highlightValue, view.colors?.field]
  )
  const selected = useMemo(
    () => ({
      selectedNodeIds: selection?.type === 'node' ? [selection.id] : [],
      selectedEdgeIds: selection?.type === 'edge' ? [selection.id] : []
    }),
    [selection]
  )

  return (
    <div className="graph-host" ref={host}>
      <Graph
        ref={ref}
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        rendererFactory={createRenderer}
        theme={theme}
        styleRules={styleRules}
        interactionStyles={dark ? darkInteraction : lightInteraction}
        highlight={highlight}
        selection={selected}
        onReady={onReady}
        onSelectionChange={({
          selectedNodeIds: [node],
          selectedEdgeIds: [edge]
        }) =>
          onSelect(
            node !== undefined
              ? { type: 'node', id: String(node) }
              : edge !== undefined
                ? { type: 'edge', id: String(edge) }
                : null
          )
        }
        ariaLabel={`${title || 'Your graph'}: ${graph.nodes.length} nodes and ${graph.edges?.length ?? 0} edges`}
      />
    </div>
  )
}

function highlightFor(
  { nodes, edges = [] }: GraphData,
  view: Presentation,
  selection: Selection,
  value: string | null
) {
  if (selection) {
    const near = edges.filter((edge) =>
      selection.type === 'edge'
        ? edge.id === selection.id
        : edge.source === selection.id || edge.target === selection.id
    )
    return {
      highlightedNodeIds: [
        ...new Set([
          ...(selection.type === 'node' ? [selection.id] : []),
          ...near.flatMap(({ source, target }) => [source, target])
        ])
      ],
      highlightedEdgeIds: near.map(({ id }) => id!)
    }
  }
  const field = view.colors?.field
  if (value === null || !field) return {}
  const ids = new Set(
    nodes
      .filter(({ data }) => String(data?.[field]) === value)
      .map(({ id }) => id)
  )
  return {
    highlightedNodeIds: [...ids],
    highlightedEdgeIds: edges
      .filter(({ source, target }) => ids.has(source) && ids.has(target))
      .map(({ id }) => id!)
  }
}

const lightInteraction = interactionFor(
  '#ffffff',
  '#101932',
  '#66728c',
  '#52607a',
  '#324fe5'
)
const darkInteraction = interactionFor(
  '#0d1426',
  '#f1f5fb',
  '#93a0b8',
  '#b6c1d2',
  '#9bb2ff'
)

function interactionFor(
  outline: string,
  ink: string,
  quiet: string,
  edge: string,
  accent: string
): InteractionStyleInput {
  return {
    dimmed: {
      node: { opacity: 0.25 },
      edge: { opacity: 0.25 },
      label: { fill: quiet }
    },
    highlight: {
      node: { stroke: outline, strokeWidth: 2 },
      edge: { stroke: edge, strokeWidth: 2 },
      label: { fill: ink, fontWeight: '600' }
    },
    hover: {
      node: { stroke: accent, strokeWidth: 3 },
      edge: { stroke: accent, strokeWidth: 2.5 }
    },
    focus: {
      node: { stroke: accent, strokeWidth: 3 },
      edge: { stroke: accent, strokeWidth: 2.5 }
    },
    selection: {
      node: { stroke: accent, strokeWidth: 4 },
      edge: { stroke: accent, strokeWidth: 3 }
    }
  }
}
