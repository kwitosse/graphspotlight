import { useMemo } from 'react'
import { createColumnsLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const meals = {
  'Tomato soup': ['Tomatoes, Onions, Cream', 'Monday, Thursday'],
  Omelette: ['Eggs, Cheese, Onions', 'Tuesday'],
  Lasagne: ['Tomatoes, Pasta, Cheese, Onions', 'Wednesday, Thursday'],
  Carbonara: ['Pasta, Eggs, Cheese', 'Friday'],
  Pancakes: ['Eggs, Milk, Flour', 'Tuesday, Friday']
}
type Meal = { column: 'Buy' | 'Cook' | 'Eat' }
const nodes = new Map<string, ReturnType<typeof card<Meal>>>()
const edges: { id: string; source: string; target: string }[] = []
const link = (source: string, target: string) =>
  edges.push({ id: source + ' ' + target, source, target })
for (const [dish, [ingredients, days]] of Object.entries(meals)) {
  nodes.set(dish, card(dish, { column: 'Cook' }))
  for (const ingredient of ingredients.split(', ')) {
    nodes.set(ingredient, card(ingredient, { column: 'Buy' }))
    link(ingredient, dish)
  }
  for (const day of days.split(', ')) {
    nodes.set(day, card(day, { column: 'Eat' }))
    link(dish, day)
  }
}
const graph = { nodes: [...nodes.values()], edges }

const tones = { Buy: 'teal', Cook: 'violet', Eat: 'amber' } as const
// On a phone, the columns become rows.
const tall = window.innerWidth < 700
const layout = createColumnsLayout<Meal>({
  column: 'column',
  columnOrder: ['Buy', 'Cook', 'Eat'],
  direction: tall ? 'TB' : 'LR',
  nodeGap: tall ? 10 : 22,
  columnGap: tall ? 130 : 200
})
const rendererFactory = cardRenderer<Meal>()

export function MealColumns() {
  const look = useLook()
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'column',
          appearance: ({ data }: { data?: Meal }) =>
            cardStyle(look.tones[tones[data!.column]])
        }
      ],
      edges: [
        {
          id: 'soft',
          appearance: {
            edge: {
              shape: tall
                ? ('curve-vertical' as const)
                : ('curve-horizontal' as const),
              arrow: { end: false }
            }
          }
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Ingredients, the dishes they go into and the days of the week"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        highlightNeighbors
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
      <p className="status" role="status">
        The layout sorts each column so that few lines cross.
      </p>
    </>
  )
}
