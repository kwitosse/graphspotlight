import { useMemo, useState } from 'react'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/core'
import type { GraphLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import type { CanvasNodeVisual } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

interface Person {
  role: string
  tone: Tone
  column: number
  row: number
}
// Name, role, team color, column, row and manager.
const staff: [string, string, Tone, number, number, string?][] = [
  ['Elena Rossi', 'Owner', 'violet', 4, 0],
  ['Omar Haddad', 'Kitchen', 'amber', 1, 1, 'Elena Rossi'],
  ['Grace Kim', 'Service', 'teal', 4, 1, 'Elena Rossi'],
  ['Peter Lind', 'Events', 'blue', 6.5, 1, 'Elena Rossi'],
  ['Yuki Sato', 'Sous chef', 'amber', 0, 2, 'Omar Haddad'],
  ['Marco Bruno', 'Pastry', 'amber', 1, 2, 'Omar Haddad'],
  ['Ana Costa', 'Grill', 'amber', 2, 2, 'Omar Haddad'],
  ['Tim Fuchs', 'Bar', 'teal', 3, 2, 'Grace Kim'],
  ['Leila Aziz', 'Wine', 'teal', 4, 2, 'Grace Kim'],
  ['Ben Okoye', 'Tables', 'teal', 5, 2, 'Grace Kim'],
  ['Nora Dahl', 'Weddings', 'blue', 6, 2, 'Peter Lind'],
  ['Sam Reyes', 'Catering', 'blue', 7, 2, 'Peter Lind']
]
const size = { width: 124, height: 56 }
const graph = {
  nodes: staff.map(([id, role, tone, column, row]) => ({
    id,
    label: id,
    data: { role, tone, column, row },
    attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size }
  })),
  edges: staff.flatMap(([id, , , , , manager]) =>
    manager ? [{ id, source: manager, target: id, directed: false }] : []
  )
}

// The chart grows downward, or to the right on a phone.
const sideways = window.innerWidth < 600
const place = (across: number, down: number) =>
  sideways ? { x: down * 1.05, y: across * 0.5 } : { x: across, y: down }

const boundsOf = (points: { x: number; y: number }[]) => {
  const xs = points.map(({ x }) => x)
  const ys = points.map(({ y }) => y)
  const minX = Math.min(...xs) - size.width / 2
  const maxX = Math.max(...xs) + size.width / 2
  const minY = Math.min(...ys) - size.height / 2
  const maxY = Math.max(...ys) + size.height / 2
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY }
}

/** Places the cards and gives every edge its own route. */
const orgLayout = (shared: boolean): GraphLayout<Person> => ({
  name: 'org-chart',
  capabilities: { edgeRoutes: true },
  run({ nodes, edges }, context) {
    const positions = nodes.map(({ id, key, data }) => ({
      id,
      key,
      position: place(data!.column * 142, data!.row * 150)
    }))
    const people = new Map(nodes.map(({ id, data }) => [id, data!]))
    return {
      positions,
      bounds: boundsOf(positions.map(({ position }) => position)),
      // Tells the graph which card sizes these routes were made for.
      provenance: context?.geometry?.provenance,
      edgeRoutes: {
        mode: 'replace',
        items: edges.map(({ id, key, source, target }) => {
          const from = people.get(source)!
          const to = people.get(target)!
          // Halfway down, all lines of one manager run on top of each other.
          const middle = ((from.row + to.row) / 2) * 150
          const bend = [
            place(from.column * 142, middle),
            place(to.column * 142, middle)
          ]
          return {
            id,
            key,
            kind: 'polyline',
            points: [
              place(from.column * 142, from.row * 150),
              ...(shared ? bend : []),
              place(to.column * 142, to.row * 150)
            ]
          }
        })
      }
    }
  }
})
const layoutOptions = {
  measureNodes: { padding: 0 },
  output: { edgeRoutes: 'required' as const }
}
const layouts = { shared: orgLayout(true), direct: orgLayout(false) }

const card: CanvasNodeVisual<Person> = {
  measuredBody: 'replace',
  bounds: () => ({ minX: -62, minY: -28, maxX: 62, maxY: 28 }),
  draw(context, { node }) {
    context.beginPath()
    context.roundRect(-62, -28, 124, 56, 10)
    context.fill()
    context.stroke()
    context.fillStyle = node.style.stroke
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = '650 16px Inter, system-ui, sans-serif'
    context.fillText(String(node.id), 0, -8)
    context.font = '14px Inter, system-ui, sans-serif'
    context.fillText(node.data!.role, 0, 12)
  },
  hitTest: ({ x, y }) => Math.abs(x) <= 62 && Math.abs(y) <= 28
}
const visuals = { node: () => card }

export function OrgLines() {
  const look = useLook()
  const [lines, setLines] = useState<keyof typeof layouts>('shared')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'team',
          appearance: ({ data }: { data?: Person }) => ({
            node: {
              ...look.tones[data!.tone],
              shape: 'rounded-rect' as const
            },
            label: { visible: false }
          })
        }
      ],
      edges: [{ id: 'line', appearance: { edge: { strokeWidth: 2 } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice
          label="Lines"
          options={[
            { value: 'shared', label: 'Shared' },
            { value: 'direct', label: 'Direct' }
          ]}
          value={lines}
          onChange={setLines}
        />
      </div>
      <Graph
        // Changing colors drops the routes, so start again in the other mode.
        key={look.mode}
        className="surface"
        ariaLabel="Who reports to whom in a restaurant"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layouts[lines]}
        layoutOptions={layoutOptions}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        interactive={{ drag: false }}
        styleRules={styleRules}
        visuals={visuals}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
