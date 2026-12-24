import { useMemo, useState } from 'react'
import { analyzeCriticalPath } from '@graphspotlight/analytics'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import type { GraphEdgeAnchorResolver } from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'
import type { CanvasNodeVisual } from '@graphspotlight/renderer'
import { useLook } from './look'

const tasks = [
  { id: 'Design', days: 3, after: [] },
  { id: 'Strip out', days: 2, after: ['Design'] },
  { id: 'Plumbing', days: 3, after: ['Strip out'] },
  { id: 'Electrics', days: 4, after: ['Strip out'] },
  { id: 'Plaster', days: 3, after: ['Plumbing', 'Electrics'] },
  { id: 'Paint', days: 2, after: ['Plaster'] },
  { id: 'Cabinet delivery', days: 7, after: ['Design'] },
  { id: 'Fit cabinets', days: 3, after: ['Paint', 'Cabinet delivery'] },
  { id: 'Tiles', days: 2, after: ['Fit cabinets'] }
]
const edges = tasks.flatMap(({ id, after }) =>
  after.map((source) => ({ id: source + ' > ' + id, source, target: id }))
)

type Task = { days: number }
// Phones are narrow: shorter days, and names below the bars.
const tall = window.innerWidth < 700
const day = tall ? 16 : 32
const row = tall ? 60 : 46
const bar = tall ? 16 : 30

// Week marks across the top, with a thin line down through the plan.
const weeks = [0, 1, 2, 3, 4].flatMap((week) => [
  {
    id: 'week-' + week,
    label: week ? 'Week ' + week : 'Start',
    position: { x: week * 7 * day, y: -70 }
  },
  {
    id: 'week-end-' + week,
    position: { x: week * 7 * day, y: tasks.length * row - 10 }
  }
])
const weekLines = [0, 1, 2, 3, 4].map((week) => ({
  id: 'week-line-' + week,
  source: 'week-' + week,
  target: 'week-end-' + week,
  directed: false
}))

/** A bar with its name inside. Its length is the duration of the task. */
function barVisual(ink: string): CanvasNodeVisual<Task> {
  return {
    measuredBody: 'replace',
    bounds: ({ size: { width, height } }) => ({
      minX: -width / 2,
      maxX: width / 2,
      minY: -height / 2,
      maxY: height / 2
    }),
    draw(canvas, { node: { id, size, style }, snapshot }) {
      canvas.beginPath()
      canvas.roundRect(-size.width / 2, -bar / 2, size.width, bar, 7)
      canvas.fillStyle = style.fill
      canvas.fill()
      canvas.strokeStyle = style.stroke
      canvas.lineWidth = style.strokeWidth / snapshot.viewport.zoom
      canvas.stroke()
      if (tall) return
      canvas.fillStyle = ink
      canvas.font = '600 13px Inter, system-ui, sans-serif'
      canvas.textAlign = 'center'
      canvas.textBaseline = 'middle'
      canvas.fillText(String(id), 0, 1)
    },
    hitTest: ({ x, y }, { node }) =>
      Math.abs(x) <= node.size.width / 2 && Math.abs(y) <= bar / 2
  }
}

/** Runs from the end of one bar down onto the start of the next. */
const dropLine: GraphEdgeAnchorResolver<Task> = ({ source, target }) => {
  if (!source.data || !target.data) return null
  const end = source.position.x + (source.data.days * day) / 2
  const start = target.position.x - (target.data.days * day) / 2 + day / 2
  return {
    source: { x: end, y: source.position.y },
    waypoints: [{ x: start, y: source.position.y }],
    target: { x: start, y: target.position.y - bar / 2 }
  }
}

export function KitchenPlan() {
  const look = useLook()
  const [delivery, setDelivery] = useState(7)

  const { graph, plan } = useMemo(() => {
    const nodes = tasks.map(({ id, days }) => ({
      id,
      data: { days: id === 'Cabinet delivery' ? delivery : days }
    }))
    const plan = analyzeCriticalPath<Task>(
      createGraphStore({ nodes, edges }).snapshot(),
      { duration: ({ data }) => data!.days }
    )
    if (plan.status !== 'complete') throw new Error('Tasks form a loop')
    const startOf = new Map(
      plan.timings.map(({ nodeId, earliestStart }) => [nodeId, earliestStart])
    )
    return {
      plan,
      graph: {
        edges: [...weekLines, ...edges],
        nodes: [
          ...weeks,
          ...nodes.map((node, index) => ({
            ...node,
            label: tall ? node.id : undefined,
            attributes: {
              [GRAPHORA_NODE_SIZE_ATTRIBUTE]: {
                width: node.data.days * day,
                height: bar
              }
            },
            position: {
              x: (startOf.get(node.id)! + node.data.days / 2) * day,
              y: index * row
            }
          }))
        ]
      }
    }
  }, [delivery])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'task',
          appearance: ({ id, data }: { id: string | number; data?: Task }) => ({
            node: data
              ? look.tones[plan.criticalNodeIds.includes(id) ? 'red' : 'blue']
              : { radius: 1 },
            label: { fontSize: tall ? 11 : 14 }
          })
        }
      ],
      edges: [
        {
          id: 'week',
          when: ({ id }: { id: string | number }) =>
            String(id).startsWith('week'),
          appearance: { edge: { strokeDash: [2, 6], opacity: 0.6 } }
        },
        {
          id: 'critical',
          when: ({ id }: { id: string | number }) =>
            plan.criticalEdgeIds.includes(id),
          appearance: {
            edge: { stroke: look.tones.red.stroke, strokeWidth: 2.5 }
          }
        }
      ]
    }),
    [look, plan]
  )
  const visuals = useMemo(() => {
    const visual = barVisual(look.theme.label.fill)
    return { node: (node: { data?: Task }) => (node.data ? visual : null) }
  }, [look])
  const spare = plan.timings.find(
    ({ nodeId }) => nodeId === 'Cabinet delivery'
  )!.slack

  return (
    <>
      <div className="toolbar">
        <label>
          Cabinet delivery takes
          <input
            type="range"
            min={3}
            max={18}
            value={delivery}
            onChange={(event) => setDelivery(event.target.valueAsNumber)}
          />
          <output>{delivery} days</output>
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Plan for a new kitchen"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        visuals={visuals}
        interactive={false}
        fitToViewOnLayout={{ padding: tall ? 26 : 36 }}
        edgeAnchors={dropLine}
      />
      <p className="status" role="status">
        The kitchen is ready after {plan.totalDuration} days.{' '}
        {spare
          ? 'The delivery can be ' + spare + ' days late without any harm.'
          : 'Every extra day of delivery moves the finish.'}
      </p>
    </>
  )
}
