import { useMemo, useState } from 'react'
import { createDendrogramLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const groups: { name: string; tone: Tone; members: Record<string, string> }[] =
  [
    {
      name: 'Mammals',
      tone: 'amber',
      members: {
        Cats: 'Lion, Tiger, Lynx',
        Whales: 'Orca, Beluga',
        Rodents: 'Mouse, Beaver, Squirrel'
      }
    },
    {
      name: 'Birds',
      tone: 'blue',
      members: { Owls: 'Barn owl, Eagle owl', Parrots: 'Kea, Macaw, Cockatoo' }
    },
    {
      name: 'Reptiles',
      tone: 'teal',
      members: {
        Turtles: 'Sea turtle, Tortoise',
        Snakes: 'Python, Cobra, Viper'
      }
    }
  ]
type Animal = { group: string; end: boolean }
const nodes = [
  { id: 'Animals', label: 'Animals', data: { group: '', end: false } }
]
const edges: { id: string; source: string; target: string }[] = []
function add(id: string, parent: string, group: string, end = false) {
  nodes.push({ id, label: id, data: { group, end } })
  edges.push({ id, source: parent, target: id })
}
for (const { name, members } of groups) {
  add(name, 'Animals', name)
  for (const [family, list] of Object.entries(members)) {
    add(family, name, name)
    for (const animal of list.split(', ')) add(animal, family, name, true)
  }
}
const graph = { nodes, edges }

const tall = window.innerWidth < 700
const layouts = {
  linear: createDendrogramLayout<Animal>({
    direction: tall ? 'LR' : 'TB',
    nodeGap: tall ? 12 : 34,
    levelGap: tall ? 60 : 70
  }),
  radial: createDendrogramLayout<Animal>({
    shape: 'radial',
    nodeGap: tall ? 18 : 26,
    levelGap: tall ? 30 : 40
  })
}
type Shape = keyof typeof layouts
const rendererFactory = () =>
  new CanvasGraphRenderer<Animal>({ labels: { minZoom: 0 } })

export function AnimalDendrogram() {
  const look = useLook()
  const [shape, setShape] = useState<Shape>('radial')
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'group',
          appearance: ({ data }: { data?: Animal }) => ({
            node: {
              ...look.tones[
                groups.find(({ name }) => name === data?.group)?.tone ?? 'gray'
              ],
              radius: data?.end ? 10 : 15
            },
            label: { fontSize: tall ? 10 : 13 }
          })
        }
      ],
      edges: [{ id: 'plain', appearance: { edge: { arrow: { end: false } } } }]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <Choice<Shape>
          label="Shape"
          options={[
            { value: 'radial', label: 'Circle' },
            { value: 'linear', label: 'Straight' }
          ]}
          value={shape}
          onChange={setShape}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Animals by class and family"
        graph={graph}
        layout={layouts[shape]}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        All animals are on the same {shape === 'radial' ? 'circle' : 'line'},
        however deep their branch is.
      </p>
    </>
  )
}
