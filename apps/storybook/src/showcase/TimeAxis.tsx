import { useMemo, useState } from 'react'
import type { GraphLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const lanes: { name: string; tone: Tone }[] = [
  { name: 'Author', tone: 'blue' },
  { name: 'Editing', tone: 'violet' },
  { name: 'Design', tone: 'teal' },
  { name: 'Printing', tone: 'amber' }
]
type Task = { lane: string; date: string; after: string }
/** How a book gets made: task, who does it, when it is due, what it waits for. */
const tasks: Record<string, Task> = {
  Outline: { lane: 'Author', date: '2026-01-12', after: '' },
  Manuscript: { lane: 'Author', date: '2026-03-20', after: 'Outline' },
  Revision: { lane: 'Author', date: '2026-05-08', after: 'Feedback' },
  Feedback: { lane: 'Editing', date: '2026-04-14', after: 'Manuscript' },
  Proofreading: { lane: 'Editing', date: '2026-06-12', after: 'Revision' },
  'Cover ideas': { lane: 'Design', date: '2026-02-16', after: 'Outline' },
  Cover: { lane: 'Design', date: '2026-04-28', after: 'Cover ideas' },
  Typesetting: { lane: 'Design', date: '2026-07-06', after: 'Proofreading' },
  'Paper order': { lane: 'Printing', date: '2026-05-22', after: 'Cover' },
  Printing: {
    lane: 'Printing',
    date: '2026-07-30',
    after: 'Typesetting, Paper order'
  }
}
const graph = {
  nodes: Object.entries(tasks).map(([id, data]) => ({ id, label: id, data })),
  edges: Object.entries(tasks).flatMap(([target, { after }]) =>
    after
      .split(', ')
      .filter(Boolean)
      .map((source) => ({ id: source + '>' + target, source, target }))
  )
}

const day = 86_400_000
const laneHeight = 110
const start = Date.parse('2026-01-01')
const toX = (date: string) => ((Date.parse(date) - start) / day) * 4.4
const width = toX('2026-08-20')

const narrow = window.matchMedia('(max-width: 40rem)').matches

/** Your own layout: the date sets x, the lane sets y. */
const timeLayout: GraphLayout<Task> = {
  name: 'time-axis',
  run({ nodes }) {
    const positions = nodes.map(({ id, key, data }) => ({
      id,
      key,
      position: {
        x: toX(data!.date),
        y:
          (lanes.findIndex(({ name }) => name === data!.lane) + 0.4) *
          laneHeight
      }
    }))
    return {
      positions,
      bounds: {
        minX: -130,
        minY: -40,
        maxX: width,
        maxY: 440,
        width: width + 130,
        height: 480
      }
    }
  }
}

function waitsFor(task: string): string[] {
  const next = graph.edges.filter(({ source }) => source === task)
  return [
    ...new Set(next.flatMap(({ target }) => [target, ...waitsFor(target)]))
  ]
}

export function TimeAxis() {
  const look = useLook()
  const [task, setTask] = useState('Manuscript')
  const later = useMemo(() => waitsFor(task), [task])
  const rendererFactory = useMemo(
    () => () => {
      const renderer = new CanvasGraphRenderer<Task>()
      renderer.addLayer({
        id: 'time-axis',
        type: 'canvas',
        coordinates: 'world',
        order: 'background',
        draw(context) {
          const { stroke } = look.tones.gray
          context.textBaseline = 'middle'
          context.strokeStyle = stroke + '55'
          lanes.forEach(({ name }, index) => {
            const top = index * laneHeight
            context.beginPath()
            context.moveTo(-130, top)
            context.lineTo(width, top)
            context.stroke()
            context.fillStyle = look.theme.label.fill
            context.font = '600 15px system-ui'
            context.fillText(name, -112, top + laneHeight / 2)
          })
          context.fillStyle = stroke
          context.font = '500 14px system-ui'
          for (let month = 1; month <= 8; month++) {
            const date = `2026-0${month}-01`
            const x = toX(date)
            context.beginPath()
            context.moveTo(x, -14)
            context.lineTo(x, lanes.length * laneHeight)
            context.stroke()
            const label = new Date(date).toLocaleString('en', {
              month: 'short',
              timeZone: 'UTC'
            })
            context.fillText(label, x + 6, -14)
          }
        }
      })
      return renderer
    },
    [look]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        ...lanes.map(({ name, tone }) => ({
          id: name,
          when: (node: { data?: Task }) => node.data?.lane === name,
          appearance: { node: { ...look.tones[tone], radius: 14 } }
        })),
        {
          id: 'independent',
          when: (node: { id: string | number }) =>
            node.id !== task && !later.includes(String(node.id)),
          appearance: { node: { opacity: 0.35 } }
        }
      ],
      edges: [
        {
          id: 'chain',
          when: (edge: { source: string | number }) =>
            edge.source === task || later.includes(String(edge.source)),
          appearance: {
            edge: { stroke: look.tones.red.stroke, strokeWidth: 3 }
          }
        }
      ]
    }),
    [look, later, task]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Schedule for making a book"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={timeLayout}
        // On a phone, start at the first month and drag sideways.
        fitToViewOnLayout={narrow ? false : { padding: 12 }}
        defaultViewport={
          narrow ? { zoom: 0.72, center: { x: 135, y: 215 } } : undefined
        }
        rendererFactory={rendererFactory}
        interactive={{ drag: false }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onNodeClick={({ nodeId }) => setTask(String(nodeId))}
      />
      <p className="status" role="status">
        {later.length === 0
          ? `Nothing waits for ${task}.`
          : `If ${task} is late, ${later.length} tasks wait: ${later.join(', ')}.`}
      </p>
    </>
  )
}
