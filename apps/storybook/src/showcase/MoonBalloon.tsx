import { useMemo, useState } from 'react'
import { createBalloonLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook } from './look'

/** The planets with their larger moons. */
const moons = {
  Mercury: '',
  Venus: '',
  Earth: 'Moon',
  Mars: 'Phobos, Deimos',
  Jupiter: 'Io, Europa, Ganymede, Callisto',
  Saturn: 'Mimas, Enceladus, Tethys, Dione, Rhea, Titan, Iapetus',
  Uranus: 'Miranda, Ariel, Umbriel, Titania, Oberon',
  Neptune: 'Triton, Proteus, Nereid'
}
type Body = { around: string | null; radius: number }
const body = (id: string, around: string | null, radius: number) => ({
  id,
  label: id,
  data: { around, radius } as Body
})
const names = (list: string) => list.split(', ').filter(Boolean)
const nodes = [
  body('Sun', null, 40),
  ...Object.entries(moons).flatMap(([planet, list]) => [
    body(planet, 'Sun', 24),
    ...names(list).map((moon) => body(moon, planet, 12))
  ])
]
const graph = {
  nodes,
  edges: nodes.slice(1).map(({ id, data }) => ({
    id,
    source: data.around!,
    target: id
  }))
}
const narrow = window.innerWidth < 700
const layout = createBalloonLayout<Body>({
  parentId: 'around',
  nodeGap: narrow ? 40 : 60
})
const rendererFactory = () =>
  new CanvasGraphRenderer<Body>({ labels: { minZoom: 0 } })

export function MoonBalloon() {
  const look = useLook()
  const [planet, setPlanet] = useState<keyof typeof moons>('Saturn')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'body',
          appearance: (node: { data?: Body }) => {
            const { around, radius } = node.data!
            const tone = !around ? 'amber' : around === 'Sun' ? 'blue' : 'gray'
            return {
              node: { ...look.tones[tone], radius },
              label: { fontSize: (narrow ? 8 : 10) + radius / 12 }
            }
          }
        }
      ],
      edges: [{ id: 'plain', appearance: { edge: { arrow: { end: false } } } }]
    }),
    [look]
  )
  const own = names(moons[planet])
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="The planets around the Sun and their larger moons"
        graph={graph}
        layout={layout}
        // Tells the layout how large each circle is.
        layoutOptions={{ measureNodes: {} }}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 20, extent: 'rendered' }}
        onNodeClick={({ nodeId, data }) => {
          const { around } = data!
          const name = around === 'Sun' ? nodeId : around
          if (name) setPlanet(name as keyof typeof moons)
        }}
      />
      <p className="status" role="status">
        <strong>{planet}:</strong>{' '}
        {own.length ? own.join(', ') + '.' : 'no moons.'}
      </p>
    </>
  )
}
