import { useMemo, useRef, useState } from 'react'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const lines: { tone: Tone; name: string; players: string[] }[] = [
  { tone: 'gray', name: 'Goal', players: ['Keller'] },
  {
    tone: 'blue',
    name: 'Defense',
    players: ['Brandt', 'Costa', 'Okoye', 'Lind']
  },
  { tone: 'violet', name: 'Midfield', players: ['Moreau', 'Silva', 'Haas'] },
  { tone: 'amber', name: 'Attack', players: ['Rossi', 'Diallo', 'Novak'] }
]
/** Passes between two players in one match. */
const passes = [
  'Keller Costa 9, Keller Okoye 8, Costa Okoye 24, Brandt Costa 14',
  'Okoye Lind 12, Costa Moreau 13, Moreau Silva 26, Silva Haas 13',
  'Lind Novak 22, Lind Haas 8, Haas Novak 15, Novak Diallo 7',
  'Brandt Rossi 9, Silva Rossi 11, Rossi Diallo 6'
]
const lineOf = new Map(
  lines.flatMap(({ name, players }) => players.map((id) => [id, name]))
)
const graph = {
  nodes: [...lineOf.keys()].map((id) => ({ id, label: id })),
  edges: passes
    .join(', ')
    .split(', ')
    .map((entry) => {
      const [source, target, count] = entry.split(' ')
      return {
        id: source + '-' + target,
        source,
        target,
        directed: false,
        data: { count: Number(count) }
      }
    })
}

const force = {
  chargeStrength: -1500,
  collisionRadius: 46,
  iterations: 500,
  seed: 38
}
const layouts = {
  passes: createForceLayout<unknown, { count: number }>({
    ...force,
    accessors: {
      // Many passes: a short, strong spring. Few passes: a long, weak one.
      linkDistance: (edge) => 260 - 7.3 * edge.data!.count,
      linkStrength: (edge) => edge.data!.count / 26
    }
  }),
  equal: createForceLayout<unknown, { count: number }>({
    ...force,
    linkDistance: 160
  })
}
const fitToView = { padding: 32, extent: 'rendered' } as const

export function PassMap() {
  const look = useLook()
  const [mode, setMode] = useState<keyof typeof layouts>('passes')
  const graphRef = useRef<GraphRef<unknown, { count: number }>>(null)
  const styleRules = useMemo(
    () => ({
      nodes: lines.map(({ name, tone }) => ({
        id: name,
        when: (node: { id: string | number }) =>
          lineOf.get(String(node.id)) === name,
        appearance: { node: look.tones[tone] }
      })),
      edges: graph.edges.map(({ id, data }) => ({
        id,
        when: (edge: { id: string | number }) => edge.id === id,
        appearance: { edge: { strokeWidth: data.count / 3 } }
      }))
    }),
    [look]
  )

  async function arrange(next: keyof typeof layouts) {
    setMode(next)
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    const result = await layouts[next].run(engine.viewSnapshot())
    engine.animateLayoutResult(result, { durationMs: 700, fitToView })
  }

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Distance"
          options={[
            { value: 'passes', label: 'By passes' },
            { value: 'equal', label: 'Same for all' }
          ]}
          value={mode}
          onChange={arrange}
        />
        <ul className="legend end">
          {lines.map(({ name, tone }) => (
            <li key={name}>
              <i
                style={{
                  background: look.tones[tone].fill,
                  borderColor: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        ref={graphRef}
        className="surface"
        ariaLabel="Passes between the players of a football team"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layouts.passes}
        fitToViewOnLayout={fitToView}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {mode === 'passes'
          ? 'Moreau and Silva stand close together: they exchanged 26 passes.'
          : 'Every line has the same target length, however many passes it stands for.'}
      </p>
    </>
  )
}
