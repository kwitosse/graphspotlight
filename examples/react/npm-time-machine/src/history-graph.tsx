import type { GraphStyleRules } from '@graphspotlight/engine'
import {
  Graph,
  GraphControls,
  GraphTimeline,
  type GraphTimeSpan,
  type GraphTimelineRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useMemo, type Ref } from 'react'
import { useMedia } from './hooks'
import { spanAt, wayTo, type History, type Installed } from './history'

const palettes = {
  light: {
    background: '#fafbfe',
    package: '#257de0',
    recent: '#f2a600',
    root: '#101932',
    line: '#a3aec3',
    label: '#1b2540'
  },
  dark: {
    background: '#0d1426',
    package: '#4b9bf0',
    recent: '#ffbd62',
    root: '#f1f5fb',
    line: '#4d5b77',
    label: '#e8edf7'
  }
}
const YEAR = 365 * 86_400_000
const monthName = new Intl.DateTimeFormat('en', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})
export const formatMonth = (time: number) => monthName.format(time)
/** The end of a span is the first month without the package. */
export function formatSpan({ from, to }: GraphTimeSpan) {
  const first = formatMonth(Number(from))
  const last = to ? formatMonth(Number(to) - 1) : 'today'
  return first === last ? first : `${first} – ${last}`
}

const fit = { padding: 24, extent: 'rendered', maxZoom: 1.25 } as const
// Room for every label would leave little for the graph on a phone.
const narrowFit = { padding: 24, maxZoom: 1.25 }

/** Names wherever there is room, also when the whole graph is in view. */
const createRenderer = () =>
  new CanvasGraphRenderer<Installed, Installed>({
    labels: { mode: 'automatic', minZoom: 0.1, avoidNodeOverlap: true }
  })

export function HistoryGraph({
  history,
  time,
  dark,
  selected,
  startAt,
  timeline,
  onTimeChange,
  onSelect
}: {
  history: History
  time: number
  dark: boolean
  selected: string | null
  /** Null plays the whole history. */
  startAt: number | null
  timeline: Ref<GraphTimelineRef>
  onTimeChange(time: number): void
  onSelect(name: string | null): void
}) {
  const colors = dark ? palettes.dark : palettes.light
  // The same graph is much smaller there, and its dots would disappear.
  const narrow = useMedia('(max-width: 800px)')
  const theme = useMemo(
    () => ({
      backgroundColor: colors.background,
      node: { fill: colors.package },
      edge: { stroke: colors.line },
      label: { fill: colors.label }
    }),
    [colors]
  )
  const uses = useMemo(() => {
    const counts = new Map<unknown, number>()
    for (const { target } of history.graph.edges ?? [])
      counts.set(target, (counts.get(target) ?? 0) + 1)
    return counts
  }, [history])

  const styleRules = useMemo<GraphStyleRules<Installed, Installed>>(
    () => ({
      nodes: [
        {
          id: 'package',
          appearance: ({ id, data }) => {
            const isRoot = id === history.name
            const since = Number(spanAt(data!, time)?.from)
            const isRecent = since > history.months[0]! && time - since < YEAR
            return {
              node: {
                fill: isRoot
                  ? colors.root
                  : isRecent
                    ? colors.recent
                    : colors.package,
                stroke: colors.background,
                strokeWidth: 1.5,
                radius:
                  (isRoot ? 40 : 10 + Math.sqrt(uses.get(id) ?? 0) * 5) *
                  (narrow ? 2 : 1)
              },
              label: {
                fill: colors.label,
                fontSize: isRoot ? 16 : 11,
                fontWeight: isRoot ? '700' : '500'
              }
            }
          }
        }
      ],
      edges: [
        {
          id: 'dependency',
          appearance: () => ({
            edge: {
              stroke: colors.line,
              strokeWidth: 1,
              arrow: { end: false }
            }
          })
        }
      ]
    }),
    [colors, history, time, uses, narrow]
  )

  const highlight = useMemo(() => {
    if (selected === null) return {}
    const way = wayTo(history, selected, time)
    return {
      highlightedNodeIds: way,
      highlightedEdgeIds: way.slice(1).map((name, i) => `${way[i]} ${name}`)
    }
  }, [history, selected, time])

  const selection = useMemo(
    () => ({ selectedNodeIds: selected === null ? [] : [selected] }),
    [selected]
  )

  return (
    <Graph<Installed, Installed>
      className="graph"
      graph={history.graph}
      layout={history.layout}
      fitToViewOnLayout={narrow ? narrowFit : fit}
      theme={theme}
      styleRules={styleRules}
      highlight={highlight}
      selection={selection}
      tooltip
      rendererFactory={createRenderer}
      onSelectionChange={({ selectedNodeIds: [id] }) =>
        onSelect(id === undefined ? null : String(id))
      }
      ariaLabel={`Packages that ${history.name} installed in ${formatMonth(time)}`}
    >
      <GraphControls position="top-right" />
      <GraphTimeline<Installed, Installed>
        ref={timeline}
        nodeTime={(node) => node.data?.spans}
        edgeTime={(edge) => edge.data?.spans}
        range={[history.months[0]!, history.months.at(-1)!]}
        formatTime={formatMonth}
        playDurationMs={24_000}
        {...(startAt === null ? { autoPlay: true } : { defaultTime: startAt })}
        onTimeChange={onTimeChange}
      />
    </Graph>
  )
}
