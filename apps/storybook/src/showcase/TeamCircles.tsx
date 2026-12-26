import { useMemo } from 'react'
import { createRegionLayer } from '@graphspotlight/engine'
import { createClusterLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

const teams: { name: string; tone: Tone; size: number; near: number[] }[] = [
  { name: 'Design', tone: 'violet', size: 9, near: [1, 2, 3] },
  { name: 'Web', tone: 'blue', size: 16, near: [2, 0, 4] },
  { name: 'App', tone: 'teal', size: 13, near: [1, 3, 5] },
  { name: 'Support', tone: 'amber', size: 11, near: [4, 2, 0] },
  { name: 'Sales', tone: 'red', size: 14, near: [3, 5, 1] },
  { name: 'Finance', tone: 'gray', size: 6, near: [4, 2] }
]
type Person = { team: string }
const people = teams.map(({ name, size }) =>
  Array.from({ length: size }, (_, index) => ({
    id: name + ' ' + (index + 1),
    label: name + ' ' + (index + 1),
    data: { team: name } as Person
  }))
)
/** Made-up mails: most stay in the team, some go to the nearest teams. */
const mails = teams.flatMap(({ size, near }, team) =>
  Array.from({ length: size }, (_, index) => [
    [team, 0],
    [team, (index * 3 + 1) % size],
    ...(index % 3 === 0
      ? [[near[(index / 3) % near.length], (index * 5) % 6]]
      : [])
  ]).flatMap((targets, index) =>
    targets.map(([other, person]) => ({
      source: people[team][index].id,
      target: people[other][person % people[other].length].id
    }))
  )
)
const graph = {
  nodes: people.flat(),
  edges: mails
    .filter(({ source, target }) => source !== target)
    .map((mail, id) => ({ id, ...mail, directed: false }))
}
const layout = createClusterLayout<Person>({
  group: 'team',
  nodeGap: 10,
  groupGap: 40
})
const rendererFactory = () => {
  const renderer = new CanvasGraphRenderer<Person>()
  renderer.addLayer(createRegionLayer({ layout }))
  return renderer
}

export function TeamCircles() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: teams.map(({ name, tone }) => ({
        id: name,
        when: ({ data }: { data?: Person }) => data?.team === name,
        appearance: {
          node: { ...look.tones[tone], radius: 18 },
          label: { visible: false }
        }
      })),
      edges: [{ id: 'soft', appearance: { edge: { opacity: 0.35 } } }]
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Who writes mails to whom in six teams"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        tooltip
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        Teams that write to each other often are close together.
      </p>
    </>
  )
}
