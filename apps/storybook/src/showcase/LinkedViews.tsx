import { useMemo, useState } from 'react'
import { Graph, type GraphSelectionInput } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

/** Position in the organization chart, then in the teamwork graph. */
const people: Record<string, [Tone, number, number, number, number]> = {
  Nora: ['gray', 0, -150, 20, -20],
  Omar: ['blue', -140, -40, -90, -90],
  Lea: ['violet', 0, -40, 90, 80],
  Sven: ['amber', 140, -40, 130, -70],
  Mia: ['blue', -185, 70, -170, -20],
  Raj: ['blue', -95, 70, -80, 30],
  Zoe: ['violet', -45, 160, -10, 110],
  Finn: ['violet', 45, 160, 190, 20],
  Ida: ['amber', 95, 70, 40, -140],
  Tom: ['amber', 185, 70, -150, 110]
}
const reports =
  'Nora Omar, Nora Lea, Nora Sven, Omar Mia, Omar Raj, Lea Zoe, Lea Finn, Sven Ida, Sven Tom'
const teamwork =
  'Raj Zoe, Raj Tom, Raj Nora, Raj Mia, Raj Omar, Raj Lea, Zoe Tom, Zoe Lea, Mia Tom, Omar Ida, Ida Sven, Sven Finn, Lea Finn, Nora Sven, Nora Ida, Omar Mia'

function draw(links: string, column: 1 | 3, directed: boolean) {
  return {
    nodes: Object.entries(people).map(([id, person]) => ({
      id,
      label: id,
      position: { x: person[column], y: person[column === 1 ? 2 : 4] },
      attributes: { tone: person[0] }
    })),
    edges: links.split(', ').map((id) => {
      const [source, target] = id.split(' ')
      return { id, source, target, directed }
    })
  }
}
const views = [
  { title: 'Who reports to whom', graph: draw(reports, 1, true) },
  { title: 'Who works together', graph: draw(teamwork, 3, false) }
]

export function LinkedViews() {
  const look = useLook()
  const [selection, setSelection] = useState<GraphSelectionInput>({
    selectedNodeIds: ['Raj']
  })
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).map(([tone, node]) => ({
        id: tone,
        when: ({ attributes }: { attributes: { tone?: unknown } }) =>
          attributes.tone === tone,
        appearance: { node }
      }))
    }),
    [look]
  )

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 20rem), 1fr))',
        gap: 1,
        background: 'var(--product-line)'
      }}
    >
      {views.map(({ title, graph }) => (
        <section key={title} style={{ background: 'var(--product-surface)' }}>
          <h2 style={{ margin: 0, padding: '0.9rem 1rem', fontSize: '1rem' }}>
            {title}
          </h2>
          <Graph
            className="surface"
            ariaLabel={title}
            graph={graph}
            theme={look.theme}
            interactionStyles={look.interactionStyles}
            styleRules={styleRules}
            selection={selection}
            onSelectionChange={({ selectedNodeIds }) =>
              setSelection({ selectedNodeIds })
            }
            fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
          />
        </section>
      ))}
    </div>
  )
}
