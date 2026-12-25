import { useMemo, useState } from 'react'
import { createForceAtlasLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const topics: { name: string; tone: Tone }[] = [
  { name: 'Baking', tone: 'amber' },
  { name: 'Cycling', tone: 'teal' },
  { name: 'Chess', tone: 'gray' },
  { name: 'Gardening', tone: 'blue' },
  { name: 'Photography', tone: 'violet' },
  { name: 'Hiking', tone: 'red' }
]
type Member = { topic: number; answers: number }

/** Made-up forum: people mostly answer the well-known members of their topic. */
function createForum() {
  let state = 7
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647
  const answers = new Array<number>(600).fill(0)
  const edges = answers.flatMap((_, index) => {
    if (index < topics.length) return []
    return Array.from({ length: next() < 0.4 ? 2 : 1 }, (_, count) => {
      const away = next() < 0.05 ? 1 + Math.floor(next() * 5) : 0
      const topic = (index + away) % topics.length
      const rank = Math.floor(next() ** 3 * (index / topics.length - 1))
      const target = topic + rank * topics.length
      answers[target]++
      return { id: index + ' ' + count, source: index, target, directed: false }
    })
  })
  return {
    nodes: answers.map((count, id) => ({
      id,
      label: 'Member ' + (id + 1),
      data: { topic: id % topics.length, answers: count } as Member
    })),
    edges
  }
}
const graph = createForum()
const layouts = {
  open: createForceAtlasLayout(),
  tight: createForceAtlasLayout({ linLog: true })
}
type Kind = keyof typeof layouts

export function ForumAtlas() {
  const look = useLook()
  const [kind, setKind] = useState<Kind>('open')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'topic',
          appearance: ({ data }: { data?: Member }) => ({
            node: {
              ...look.tones[topics[data!.topic].tone],
              radius: 7 + Math.sqrt(data!.answers) * 2.5
            },
            label: { visible: false }
          })
        }
      ],
      edges: [{ id: 'soft', appearance: { edge: { opacity: 0.3 } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice<Kind>
          label="Groups"
          options={[
            { value: 'open', label: 'Spread out' },
            { value: 'tight', label: 'Tight' }
          ]}
          value={kind}
          onChange={setKind}
        />
        <ul className="legend end">
          {topics.map(({ name, tone }) => (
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
        className="surface"
        ariaLabel="600 forum members and who answers whom"
        graph={graph}
        layout={layouts[kind]}
        layoutOptions={{ measureNodes: {} }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        tooltip
        fitToViewOnLayout={{ padding: 20, extent: 'rendered' }}
      />
      <p className="status" role="status">
        600 members and {graph.edges.length} answers. The layout was not told
        about the topics.
      </p>
    </>
  )
}
