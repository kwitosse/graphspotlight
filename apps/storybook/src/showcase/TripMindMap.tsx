import { useMemo, useState } from 'react'
import { createMindMapLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

const topic = 'Week in Lisbon'
const branches: { name: string; tone: Tone; ideas: string }[] = [
  { name: 'Getting there', tone: 'blue', ideas: 'Night train, Flight, Bus' },
  { name: 'See', tone: 'violet', ideas: 'Castle, Tile museum, Aquarium' },
  { name: 'Eat', tone: 'amber', ideas: 'Custard tarts, Grilled sardines' },
  { name: 'Day trips', tone: 'teal', ideas: 'Sintra, Cascais, Setúbal' },
  { name: 'Pack', tone: 'red', ideas: 'Good shoes, Sun cream' }
]
type Idea = { branch: string }
const start = [
  card<Idea>(topic, { branch: '' }),
  ...branches.flatMap(({ name, ideas }) => [
    card<Idea>(name, { branch: name }),
    ...ideas.split(', ').map((idea) => card<Idea>(idea, { branch: name }))
  ])
]
const narrow = window.innerWidth < 700
const layout = createMindMapLayout<Idea>({
  rootId: topic,
  levelGap: narrow ? 20 : 56,
  nodeGap: 16
})
const rendererFactory = cardRenderer<Idea>()

export function TripMindMap() {
  const look = useLook()
  const [nodes, setNodes] = useState(start)
  const [text, setText] = useState('Fado concert')
  const [branch, setBranch] = useState('See')
  const graph = useMemo(
    () => ({
      nodes,
      edges: nodes.slice(1).map(({ id, data }) => ({
        id: 'to ' + id,
        source: id === data.branch ? topic : data.branch,
        target: id
      }))
    }),
    [nodes]
  )
  const styleRules = useMemo(() => {
    const colors = (node: { data?: Idea }) =>
      look.tones[
        branches.find(({ name }) => name === node.data?.branch)?.tone ?? 'gray'
      ]
    return {
      nodes: [
        {
          id: 'branch',
          appearance: (node: { data?: Idea }) => cardStyle(colors(node))
        }
      ],
      edges: [
        {
          id: 'soft',
          appearance: {
            edge: {
              shape: 'curve-horizontal' as const,
              strokeWidth: 2,
              arrow: { end: false }
            }
          }
        }
      ]
    }
  }, [look])
  const known = nodes.some(({ id }) => id === text.trim())
  return (
    <>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          setNodes([...nodes, card<Idea>(text.trim(), { branch })])
          setText('')
        }}
      >
        <input
          type="text"
          aria-label="New idea"
          maxLength={30}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button disabled={!text.trim() || known}>Add to {branch}</button>
      </form>
      <Graph
        className="surface"
        ariaLabel="Mind map of a trip"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        onNodeClick={({ data }) => {
          if (data?.branch) setBranch(data.branch)
        }}
      />
      <p className="status" role="status">
        {nodes.length - 1 - branches.length} ideas. New ones go to{' '}
        <strong>{branch}</strong>.
      </p>
    </>
  )
}
