import { useMemo } from 'react'
import { createHiveLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

const groups: { name: string; tone: Tone; members: string }[] = [
  {
    name: 'Plants',
    tone: 'teal',
    members: 'Grass, Clover, Oak, Berries, Reeds'
  },
  {
    name: 'Plant eaters',
    tone: 'amber',
    members: 'Rabbit, Deer, Mouse, Beetle, Caterpillar, Vole'
  },
  { name: 'Hunters', tone: 'red', members: 'Fox, Owl, Hawk, Hedgehog, Weasel' }
]
const eats = {
  Rabbit: 'Grass, Clover',
  Deer: 'Grass, Clover, Oak, Berries',
  Mouse: 'Grass, Oak, Berries',
  Beetle: 'Oak, Reeds',
  Caterpillar: 'Oak, Clover',
  Vole: 'Grass, Reeds',
  Fox: 'Rabbit, Mouse, Vole, Beetle, Berries',
  Owl: 'Mouse, Vole',
  Hawk: 'Mouse, Rabbit, Vole',
  Hedgehog: 'Beetle, Caterpillar',
  Weasel: 'Mouse, Vole, Rabbit'
}
type Species = { group: string }
const graph = {
  nodes: groups.flatMap(({ name, members }) =>
    members.split(', ').map((id) => card<Species>(id, { group: name }))
  ),
  edges: Object.entries(eats).flatMap(([target, food]) =>
    food
      .split(', ')
      .map((source) => ({ id: source + ' ' + target, source, target }))
  )
}
const layout = createHiveLayout<Species>({
  axis: 'group',
  axisOrder: groups.map(({ name }) => name),
  nodeGap: 8,
  innerRadius: 70
})
const rendererFactory = cardRenderer<Species>()

export function FoodHive() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: groups.map(({ name, tone }) => ({
        id: name,
        when: ({ data }: { data?: Species }) => data?.group === name,
        appearance: cardStyle(look.tones[tone])
      })),
      edges: [
        {
          id: 'soft',
          appearance: { edge: { opacity: 0.55, arrow: { end: false } } }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {groups.map(({ name, tone }) => (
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
        ariaLabel="Plants, plant eaters and hunters on three axes"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        Only one line leads from the plants straight to the hunters: the fox
        likes berries.
      </p>
    </>
  )
}
