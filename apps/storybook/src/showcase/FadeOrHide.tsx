import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

type Diet = 'any' | 'vegetarian' | 'vegan'
const dishes: Record<
  string,
  { diet: Diet; at: [number, number]; needs: string }
> = {
  Lasagne: {
    diet: 'any',
    at: [-200, -120],
    needs: 'Beef, Cheese, Tomato, Pasta'
  },
  Chili: { diet: 'any', at: [-240, 70], needs: 'Beef, Beans, Tomato, Onion' },
  'Margherita pizza': {
    diet: 'vegetarian',
    at: [-60, -150],
    needs: 'Cheese, Tomato, Flour'
  },
  Pancakes: { diet: 'vegetarian', at: [180, -160], needs: 'Flour, Egg, Milk' },
  Hummus: { diet: 'vegan', at: [90, 150], needs: 'Chickpeas, Garlic, Lemon' },
  'Lentil soup': {
    diet: 'vegan',
    at: [-60, 150],
    needs: 'Lentils, Onion, Garlic, Tomato'
  },
  Focaccia: {
    diet: 'vegan',
    at: [100, -30],
    needs: 'Flour, Garlic, Olive oil'
  },
  Tabbouleh: { diet: 'vegan', at: [240, 60], needs: 'Lemon, Tomato, Olive oil' }
}
const ingredients: Record<string, [number, number]> = {
  Beef: [-330, -40],
  Cheese: [-130, -60],
  Pasta: [-330, -150],
  Beans: [-340, 110],
  Tomato: [-60, 20],
  Onion: [-160, 130],
  Flour: [60, -120],
  Egg: [290, -110],
  Milk: [290, -200],
  Chickpeas: [190, 180],
  Garlic: [40, 60],
  Lemon: [170, 110],
  Lentils: [-150, 200],
  'Olive oil': [210, -30]
}
const suits = (dish: Diet, wanted: Diet) =>
  wanted === 'any' || dish === 'vegan' || dish === wanted
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.6, 1.4] : [1.35, 1]
const graph = {
  nodes: [
    ...Object.entries(dishes).map(
      ([
        id,
        {
          diet,
          at: [x, y]
        }
      ]) => ({
        id,
        label: id,
        position: { x: x * wide, y: y * tall },
        data: { dish: true, diets: [diet] }
      })
    ),
    // An ingredient belongs to the diets of the dishes that use it.
    ...Object.entries(ingredients).map(([id, [x, y]]) => ({
      id,
      label: id,
      position: { x: x * wide, y: y * tall },
      data: {
        dish: false,
        diets: Object.values(dishes)
          .filter(({ needs }) => needs.split(', ').includes(id))
          .map(({ diet }) => diet)
      }
    }))
  ],
  edges: Object.entries(dishes).flatMap(([source, { diet, needs }]) =>
    needs.split(', ').map((target) => ({
      id: source + ' needs ' + target,
      source,
      target,
      directed: false,
      data: { diets: [diet] }
    }))
  )
}
type Item = { data?: { diets: Diet[]; dish?: boolean } }

export function FadeOrHide() {
  const look = useLook()
  const [wanted, setWanted] = useState<Diet>('vegan')
  const [others, setOthers] = useState<'fade' | 'hide'>('fade')

  const { styleRules, viewFilters } = useMemo(() => {
    const matches = ({ data }: Item) =>
      data!.diets.some((diet) => suits(diet, wanted))
    const faded = (item: Item) => !matches(item)
    return {
      styleRules: {
        nodes: [
          {
            id: 'ingredient',
            appearance: { node: { ...look.tones.gray, radius: 12 } }
          },
          {
            id: 'dish',
            when: ({ data }: Item) => data!.dish === true,
            appearance: { node: { ...look.tones.teal, radius: 24 } }
          },
          {
            id: 'fade',
            when: faded,
            appearance: {
              node: { opacity: 0.18 },
              label: { fill: look.tones.gray.stroke, fontWeight: '400' }
            }
          }
        ],
        edges: [
          { id: 'fade', when: faded, appearance: { edge: { opacity: 0.18 } } }
        ]
      },
      viewFilters:
        others === 'hide'
          ? [
              { id: 'node', kind: 'node-filter' as const, predicate: matches },
              { id: 'edge', kind: 'edge-filter' as const, predicate: matches }
            ]
          : []
    }
  }, [look, wanted, others])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Diet"
          options={[
            { value: 'any', label: 'Any' },
            { value: 'vegetarian', label: 'Vegetarian' },
            { value: 'vegan', label: 'Vegan' }
          ]}
          value={wanted}
          onChange={setWanted}
        />
        <Choice
          label="Everything else"
          options={[
            { value: 'fade', label: 'Fade' },
            { value: 'hide', label: 'Hide' }
          ]}
          value={others}
          onChange={setOthers}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Dishes and their ingredients"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        viewFilters={viewFilters}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
