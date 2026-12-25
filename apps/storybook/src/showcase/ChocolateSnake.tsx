import { useMemo, useState } from 'react'
import { createSnakeLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook, type Tone } from './look'

const places: { name: string; tone: Tone; steps: string }[] = [
  {
    name: 'Farm',
    tone: 'teal',
    steps: 'Harvest pods, Open pods, Ferment beans, Dry beans, Fill sacks'
  },
  {
    name: 'Factory',
    tone: 'amber',
    steps:
      'Clean beans, Roast, Crack shells, Grind, Add sugar, Refine, Stir for hours'
  },
  {
    name: 'Workshop',
    tone: 'violet',
    steps: 'Temper, Pour, Cool, Wrap'
  }
]
type Step = { place: string; number: number }
const steps = places.flatMap(({ name, steps }) =>
  steps.split(', ').map((step) => ({ step, place: name }))
)
const graph = {
  nodes: steps.map(({ step, place }, index) =>
    card<Step>(step, { place, number: index + 1 }, `${index + 1}. ${step}`)
  ),
  edges: steps.slice(1).map(({ step }, index) => ({
    id: 'to ' + step,
    source: steps[index].step,
    target: step
  }))
}
const layout = createSnakeLayout<Step>({
  order: 'number',
  columns: window.innerWidth < 700 ? 2 : 4,
  nodeGap: 44
})
const rendererFactory = cardRenderer<Step>()

export function ChocolateSnake() {
  const look = useLook()
  const [current, setCurrent] = useState(steps[0])
  const styleRules = useMemo(
    () => ({
      nodes: places.map(({ name, tone }) => ({
        id: name,
        when: ({ data }: { data?: Step }) => data?.place === name,
        appearance: cardStyle(look.tones[tone])
      }))
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {places.map(({ name, tone }) => (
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
        ariaLabel="Sixteen steps from cocoa pod to chocolate bar"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false }}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
        onNodeClick={({ nodeId }) =>
          setCurrent(steps.find(({ step }) => step === nodeId)!)
        }
      />
      <p className="status" role="status">
        <strong>{current.step}</strong> is step {steps.indexOf(current) + 1} of{' '}
        {steps.length}. Place: {current.place}.
      </p>
    </>
  )
}
