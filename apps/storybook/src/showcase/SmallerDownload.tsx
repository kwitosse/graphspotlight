import { useMemo, useState } from 'react'
import { Graph, SlimGraph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook, type Tone } from './look'

const steps: Record<string, [x: number, y: number, tone: Tone]> = {
  'Egg yolks': [-330, -120, 'amber'],
  Sugar: [-330, -20, 'amber'],
  Mascarpone: [-330, 80, 'amber'],
  Espresso: [-330, 180, 'amber'],
  Whisk: [-150, -70, 'blue'],
  'Fold in': [0, 0, 'blue'],
  Ladyfingers: [-150, 82, 'amber'],
  'Dip briefly': [0, 160, 'blue'],
  Layer: [150, 80, 'blue'],
  'Chill overnight': [300, 80, 'violet'],
  Tiramisu: [450, 80, 'teal']
}
const order = `Egg yolks > Whisk, Sugar > Whisk, Whisk > Fold in,
  Mascarpone > Fold in, Fold in > Layer, Espresso > Dip briefly,
  Ladyfingers > Dip briefly, Dip briefly > Layer, Layer > Chill overnight,
  Chill overnight > Tiramisu`
// A phone shows the recipe from top to bottom.
const narrow = matchMedia('(max-width: 42rem)').matches
const graph = {
  nodes: Object.entries(steps).map(([id, [x, y]]) => ({
    id,
    label: id,
    position: narrow ? { x: y, y: x } : { x, y }
  })),
  edges: order.split(',').map((step) => {
    const [source, target] = step.trim().split(' > ')
    return { id: step.trim(), source: source!, target: target! }
  })
}
const fit = { padding: 36, extent: 'rendered' } as const

export function RecipeGraph() {
  const look = useLook()
  const [slim, setSlim] = useState('SlimGraph')
  // A real app imports only one of the two.
  const Component = slim === 'SlimGraph' ? SlimGraph : Graph
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(steps).map(([id, [, , tone]]) => ({
        id,
        when: (node: { id: string | number }) => node.id === id,
        appearance: { node: { ...look.tones[tone], radius: 24 } }
      }))
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Component"
          options={[
            { value: 'SlimGraph', label: 'SlimGraph' },
            { value: 'Graph', label: 'Graph' }
          ]}
          value={slim}
          onChange={setSlim}
        />
      </div>
      <Component
        key={slim}
        className="surface"
        ariaLabel="How to make tiramisu"
        graph={graph}
        fitToViewOnLayout={fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {slim === 'SlimGraph'
          ? '119 KB download. Without image export and moving edges.'
          : '140 KB download. With image export and moving edges.'}
      </p>
    </>
  )
}
