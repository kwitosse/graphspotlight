import {
  Graph,
  GraphControls,
  GraphTimeline,
  type GraphRef,
  type GraphStyleRules,
  type GraphTimelineRef,
  type GraphViewGroup
} from '@graphspotlight/react'
import {
  createForceLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  type InteractionStyleInput,
  type RenderThemeInput
} from '@graphspotlight/renderer'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject
} from 'react'
import type { Trace, ViewLink, ViewNode, VisibleGraph } from './case'
import { formatDay } from './format'
import { useDarkMode, useMedia } from './hooks'
import { FLAGGED, KINDS } from './kinds'
import { CASE_END, CASE_START } from './sample'

export type View = 'network' | 'flow' | 'groups'
export type Selection = { type: 'node' | 'link'; id: string } | null

const palettes = {
  light: {
    background: '#fafbfe',
    line: '#a3aec3',
    ink: '#1b2540',
    quiet: '#66728c',
    outline: '#ffffff',
    accent: '#324fe5',
    money: '#d1293d'
  },
  dark: {
    background: '#0d1426',
    line: '#4d5b77',
    ink: '#e8edf7',
    quiet: '#93a0b8',
    outline: '#0d1426',
    accent: '#9bb2ff',
    money: '#ff7f8a'
  }
}
type Palette = (typeof palettes)['light']
const RADIUS = 20
const fit = { padding: 32, extent: 'rendered', maxZoom: 1.25 } as const

const layouts = {
  network: createForceLayout({
    linkDistance: 150,
    chargeStrength: -1100,
    centerStrength: 0.07,
    collisionRadius: 40,
    iterations: 260
  }),
  flow: createHierarchicalLayout({
    direction: 'LR',
    rankSpacing: 190,
    nodeSpacing: 92
  }),
  /** Phones need the room for the names. */
  narrowFlow: createHierarchicalLayout({
    direction: 'LR',
    rankSpacing: 125,
    nodeSpacing: 84
  }),
  // The automatic layout of the library makes room for the boxes of groups.
  groups: undefined
}

export interface GraphViewProps {
  graph: VisibleGraph
  view: View
  selection: Selection
  trace: Trace | null
  groups: readonly GraphViewGroup[]
  closedGroups: readonly string[]
  /** Nodes to keep in full color, or null for all. */
  focus: readonly string[] | null
  /** False arranges a new graph from scratch. */
  keepPlaces: boolean
  /** The payments between these two moments are shown. */
  span: readonly [number, number]
  timeline: Ref<GraphTimelineRef>
  graphRef: RefObject<GraphRef<ViewNode, ViewLink>>
  onSpanChange(span: readonly [number, number]): void
  onSelect(selection: Selection): void
  onExpand(id: string): void
  onClosedGroups(ids: readonly string[]): void
}

export function GraphView(props: GraphViewProps) {
  const { graph, view, selection, trace, span, graphRef } = props
  const renderer = useRef<CanvasGraphRenderer<ViewNode, ViewLink> | null>(null)
  const [rendererFactory] = useState(
    () => () => (renderer.current = createCaseRenderer())
  )
  const mode = useDarkMode() ? 'dark' : 'light'
  const colors = palettes[mode]
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)')
  const narrow = useMedia('(max-width: 900px)')

  // Dots run along the traced payments in the direction of the money.
  useEffect(() => {
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    renderer.current?.setEdgeFlow({
      enabled: trace !== null,
      activeEdgeIds: trace?.links ?? [],
      sourceContext: () => ({
        source: engine.snapshot(),
        view: engine.viewSnapshot()
      }),
      dotRadius: 3,
      dotColor: colors.ink
    })
  }, [trace, colors])

  // Opened neighbors start next to the party they belong to. Then everything
  // moves a little to make room, so the picture stays recognizable.
  const count = graph.nodes.length
  const lastCount = useRef(count)
  useEffect(() => {
    const engine = graphRef.current?.getEngine()
    const grew = count > lastCount.current
    lastCount.current = count
    if (!engine || !grew || !props.keepPlaces || view !== 'network') return
    const animation = engine.animateLayoutResult(
      layouts.network.run(engine.snapshot()),
      { durationMs: 500, fitToView: fit, reducedMotion }
    )
    return () => animation.cancel()
  }, [count, view, props.keepPlaces, reducedMotion])

  const styleRules = useMemo<GraphStyleRules<ViewNode, ViewLink>>(
    () => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ data }) => {
            // A closed group has no record of its own.
            if (!data) return { node: { fill: KINDS.business.color[mode] } }
            const { shape, color } = KINDS[data.kind]
            return {
              node: {
                shape,
                fill: (data.flagged ? FLAGGED : color)[mode],
                stroke: colors.outline,
                strokeWidth: 2,
                radius: RADIUS
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'payment',
          appearance: ({ id, source, target, data }) => {
            if (!data) return null
            const traced = trace?.amounts.get(String(id))
            if (data.type === 'uses')
              return {
                edge: {
                  stroke: colors.line,
                  strokeWidth: 1.5,
                  strokeDash: [2, 4],
                  arrow: { end: false }
                },
                label: { visible: false }
              }
            const sent = data.payments
              .filter(
                (payment) => payment.time >= span[0] && payment.time <= span[1]
              )
              .reduce((sum, payment) => sum + payment.amount, 0)
            const near =
              selection?.id === (selection?.type === 'link' ? id : source) ||
              selection?.id === target
            return {
              edge: {
                stroke: traced === undefined ? colors.line : colors.money,
                strokeWidth: 1 + Math.min(6, Math.sqrt(sent) / 20),
                arrow: { end: true, size: 9 }
              },
              label: { visible: near || traced !== undefined }
            }
          }
        }
      ]
    }),
    [colors, mode, span, trace, selection]
  )

  const highlight = useMemo(() => {
    const ids = props.focus
    if (!ids) return {}
    const inside = new Set(ids)
    return {
      highlightedNodeIds: ids,
      highlightedEdgeIds: trace
        ? trace.links
        : graph.edges
            .filter(({ source, target }) =>
              selection?.type === 'node'
                ? source === selection.id || target === selection.id
                : inside.has(String(source)) && inside.has(String(target))
            )
            .map(({ id }) => id!)
    }
  }, [props.focus, trace, graph, selection])

  const selected = useMemo(
    () => ({
      selectedNodeIds: selection?.type === 'node' ? [selection.id] : [],
      selectedEdgeIds: selection?.type === 'link' ? [selection.id] : []
    }),
    [selection]
  )

  return (
    <Graph<ViewNode, ViewLink>
      ref={graphRef}
      className="graph"
      graph={graph}
      graphUpdatePolicy={props.keepPlaces ? 'preserve' : 'relayout'}
      // Groups start with their own arrangement, so that boxes stay apart.
      key={view === 'groups' ? 'groups' : 'parties'}
      layout={layouts[view === 'flow' && narrow ? 'narrowFlow' : view]}
      fitToViewOnLayout={fit}
      rendererFactory={rendererFactory}
      theme={themes[mode]}
      styleRules={styleRules}
      interactionStyles={interactions[mode]}
      interactionStyleMode="replace"
      highlight={highlight}
      selection={selected}
      tooltip
      {...(view === 'groups'
        ? {
            groups: props.groups,
            collapsedGroupIds: props.closedGroups,
            onCollapsedGroupsChange: props.onClosedGroups
          }
        : {})}
      onSelectionChange={({
        selectedNodeIds: [node],
        selectedEdgeIds: [edge]
      }) =>
        props.onSelect(
          node !== undefined
            ? { type: 'node', id: String(node) }
            : edge !== undefined
              ? { type: 'link', id: String(edge) }
              : null
        )
      }
      onNodeDoubleClick={({ nodeId }) => props.onExpand(String(nodeId))}
      ariaLabel={`Case graph with ${graph.nodes.length} parties and ${graph.edges.length} connections`}
    >
      {!narrow && <GraphControls position="top-right" />}
      <GraphTimeline<ViewNode, ViewLink>
        ref={props.timeline}
        edgeTime={({ data }) =>
          data?.type === 'payment'
            ? data.payments.map(({ time }) => time)
            : data?.type === 'uses'
              ? { from: data.since }
              : undefined
        }
        range={[CASE_START, CASE_END]}
        selectSpan
        defaultSpan={span}
        compareSelection
        formatTime={formatDay}
        playDurationMs={16_000}
        onSpanChange={props.onSpanChange}
      />
    </Graph>
  )
}

const themeFor = (colors: Palette): RenderThemeInput => ({
  backgroundColor: colors.background,
  node: { radius: RADIUS },
  edge: { stroke: colors.line },
  label: {
    visible: true,
    fill: colors.ink,
    fontSize: 12,
    fontWeight: '600',
    maxWidth: 120,
    maxLines: 2
  }
})
const themes = {
  light: themeFor(palettes.light),
  dark: themeFor(palettes.dark)
}

/** Highlighted items keep their own colors, because red and width mean something. */
const interactionFor = ({ quiet, accent }: Palette): InteractionStyleInput => ({
  dimmed: {
    node: { opacity: 0.25 },
    edge: { opacity: 0.2 },
    label: { fill: quiet }
  },
  hover: { node: { stroke: accent, strokeWidth: 3 } },
  selection: {
    node: { stroke: accent, strokeWidth: 4, haloWidth: 8 },
    edge: { stroke: accent }
  }
})
const interactions = {
  light: interactionFor(palettes.light),
  dark: interactionFor(palettes.dark)
}

const icons = new Map<string, Path2D>()
function iconOf(path: string) {
  let icon = icons.get(path)
  if (!icon) icons.set(path, (icon = new Path2D(path)))
  return icon
}

/** The standard Canvas renderer plus an icon and a "+3" badge on each node. */
function createCaseRenderer() {
  const renderer = new CanvasGraphRenderer<ViewNode, ViewLink>({
    labels: {
      mode: 'automatic',
      minZoom: 0.4,
      edgeMinZoom: 0.5,
      avoidNodeOverlap: true
    }
  })
  renderer.addLayer({
    id: 'kind-icons',
    type: 'canvas',
    coordinates: 'world',
    order: 'decoration',
    draw(context, { snapshot, viewport }) {
      if (RADIUS * viewport.zoom < 6) return
      for (const { data, style, position } of snapshot.nodes) {
        if (!data) continue
        context.save()
        context.globalAlpha = style.opacity
        context.translate(position.x, position.y)
        context.save()
        context.translate(-11, -11)
        context.scale(22 / 24, 22 / 24)
        context.strokeStyle = '#ffffff'
        context.lineWidth = 1.9
        context.lineCap = context.lineJoin = 'round'
        context.stroke(iconOf(KINDS[data.kind].icon))
        context.restore()
        if (data.missing > 0) drawBadge(context, `+${data.missing}`)
        context.restore()
      }
    }
  })
  return renderer
}

function drawBadge(context: CanvasRenderingContext2D, text: string) {
  const width = 11 + text.length * 6
  context.fillStyle = '#101932'
  context.strokeStyle = '#ffffff'
  context.lineWidth = 1.5
  context.beginPath()
  context.roundRect(17 - width / 2, -25, width, 16, 8)
  context.fill()
  context.stroke()
  context.fillStyle = '#ffffff'
  context.font = '700 10px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 17, -16.5)
}
