import { useMemo, useRef, useState } from 'react'
import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

const reports = [
  'Olivia Marcus, Olivia Priya, Olivia Tom',
  'Marcus Lena, Marcus Jonas, Priya Sam, Priya Aisha, Priya Diego, Tom Nora',
  'Aisha Yuki, Aisha Omar, Aisha Ruth'
]
const edges = reports
  .join(', ')
  .split(', ')
  .map((pair) => {
    const [source, target] = pair.split(' ')
    return { id: pair, source, target }
  })
const people = [
  ...new Set(edges.flatMap(({ source, target }) => [source, target]))
]
const graph = { nodes: people.map((id) => ({ id, label: id })), edges }

const narrow = window.matchMedia('(max-width: 40rem)').matches
/** The tree follows links both ways, so anybody can be at the top. */
const treeFrom = (person: string) =>
  createTreeLayout({
    rootIds: [person],
    traversal: 'undirected',
    direction: narrow ? 'LR' : 'TB',
    nodeGap: narrow ? 64 : 100,
    levelGap: narrow ? 95 : 88
  })
const initialLayout = treeFrom('Olivia')
const fitToView = { padding: 32, extent: 'rendered' } as const

export function RerootTree() {
  const look = useLook()
  const [top, setTop] = useState('Olivia')
  const graphRef = useRef<GraphRef>(null)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'person',
          when: () => true,
          appearance: {
            node: { ...look.tones.blue, radius: narrow ? 11 : 22 },
            label: { fontSize: narrow ? 12 : 14 }
          }
        },
        {
          id: 'top',
          when: (node: { id: string | number }) => node.id === top,
          appearance: {
            node: { ...look.tones.amber, radius: narrow ? 18 : 28 }
          }
        }
      ]
    }),
    [look, top]
  )

  async function moveToTop(person: string) {
    setTop(person)
    const engine = graphRef.current?.getEngine()
    if (!engine) return
    const result = await treeFrom(person).run(engine.viewSnapshot())
    engine.animateLayoutResult(result, { durationMs: 700, fitToView })
  }

  const manager = edges.find(({ target }) => target === top)?.source
  const team = edges.filter(({ source }) => source === top)
  return (
    <>
      <Graph
        ref={graphRef}
        className="surface"
        ariaLabel="Who reports to whom"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={initialLayout}
        fitToViewOnLayout={fitToView}
        interactive={{ selection: false }}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onNodeClick={({ nodeId }) => void moveToTop(String(nodeId))}
      />
      <p className="status" role="status">
        <strong>{top}</strong>{' '}
        {manager ? `reports to ${manager}` : 'leads the company'}
        {team.length > 0 &&
          ` and manages ${team.map(({ target }) => target).join(', ')}`}
        .
      </p>
    </>
  )
}
