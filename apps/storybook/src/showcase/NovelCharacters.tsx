import { UndirectedGraph } from 'graphology'
import { useMemo, useState } from 'react'
import { graphologyToRawGraph } from '@graphspotlight/adapter-graphology'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

// Phones are taller than wide, so the picture is turned there.
const tall = matchMedia('(max-width: 42rem)').matches

/** Who talks to whom in “Pride and Prejudice”, as an ordinary Graphology graph. */
function novel() {
  const graph = new UndirectedGraph()
  const add = (name: string, x: number, y: number) =>
    graph.addNode(name, { label: name, x: tall ? y : x, y: tall ? x : y })
  add('Elizabeth', 0, 0)
  add('Darcy', 180, -70)
  add('Jane', -70, -130)
  add('Bingley', 80, -180)
  add('Mr Bennet', -200, -60)
  add('Mrs Bennet', -230, 50)
  add('Lydia', -90, 140)
  add('Wickham', 70, 150)
  add('Charlotte', -240, 160)
  add('Mr Collins', -370, 100)
  add('Lady Catherine', 340, 10)
  add('Georgiana', 270, 120)
  add('Caroline', 260, -180)
  const talks = {
    Elizabeth:
      'Darcy, Jane, Mr Bennet, Mrs Bennet, Lydia, Wickham, Charlotte, Georgiana, Lady Catherine',
    Darcy: 'Bingley, Wickham, Caroline, Georgiana, Lady Catherine',
    Jane: 'Bingley, Mr Bennet, Mrs Bennet',
    Bingley: 'Caroline',
    Lydia: 'Wickham, Mrs Bennet',
    'Mr Collins': 'Charlotte, Mrs Bennet',
    'Mr Bennet': 'Mrs Bennet'
  }
  for (const [name, others] of Object.entries(talks))
    for (const other of others.split(', ')) graph.addEdge(name, other)
  return graph
}

export function NovelCharacters() {
  const look = useLook()
  const [people, setPeople] = useState(novel)
  const graph = useMemo(() => graphologyToRawGraph(people), [people])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'size-by-contacts',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones.violet,
              radius: 12 + 3 * (people.hasNode(id) ? people.degree(id) : 0)
            }
          })
        }
      ]
    }),
    [look, people]
  )

  // Edit your own graph as usual, then hand over the new version.
  function remove(name: string | number) {
    const next = people.copy()
    next.dropNode(name)
    setPeople(next)
  }

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Conversations in Pride and Prejudice"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => remove(nodeId)}
      />
      <p className="status" role="status">
        {people.order} characters, {people.size} conversations. Larger circles
        talk to more people.
      </p>
    </>
  )
}
