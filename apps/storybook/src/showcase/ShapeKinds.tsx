import { useMemo, useState } from 'react'
import { Graph, type GraphStyleRules } from '@graphspotlight/react'
import { useLook } from './look'

type Kind = 'ingredient' | 'step' | 'tool' | 'question'

// A phone shows the recipe from top to bottom.
const upright = window.innerWidth < 600
const item = (id: string, kind: Kind, x: number, y: number) => ({
  id,
  label: id,
  position: upright ? { x: y * 0.85, y: x * 0.95 } : { x, y },
  data: { kind }
})
const graph = {
  nodes: [
    item('Flour', 'ingredient', -400, -140),
    item('Milk', 'ingredient', -430, 0),
    item('Eggs', 'ingredient', -400, 140),
    item('Whisk', 'tool', -250, -150),
    item('Mix the batter', 'step', -240, 0),
    item('Butter', 'ingredient', -90, 140),
    item('Pan', 'tool', -80, -150),
    item('Bake one side', 'step', -70, 0),
    item('Golden?', 'question', 100, 0),
    item('Flip', 'step', 260, 0),
    item('Berries', 'ingredient', 260, 140),
    item('Serve', 'step', 420, 0)
  ],
  edges: [
    ['Flour', 'Mix the batter'],
    ['Milk', 'Mix the batter'],
    ['Eggs', 'Mix the batter'],
    ['Whisk', 'Mix the batter'],
    ['Mix the batter', 'Bake one side'],
    ['Butter', 'Bake one side'],
    ['Pan', 'Bake one side'],
    ['Bake one side', 'Golden?'],
    ['Golden?', 'Flip'],
    ['Flip', 'Serve'],
    ['Berries', 'Serve']
  ].map(([source, target]) => ({ id: source + ' ' + target, source, target }))
}
const looks = {
  ingredient: { shape: 'circle', tone: 'teal', radius: 24, name: 'Ingredient' },
  step: { shape: 'rounded-rect', tone: 'blue', radius: 26, name: 'Step' },
  tool: { shape: 'square', tone: 'gray', radius: 23, name: 'Tool' },
  question: { shape: 'diamond', tone: 'amber', radius: 34, name: 'Check' }
} as const

export function ShapeKinds() {
  const look = useLook()
  const [color, setColor] = useState(true)
  const styleRules = useMemo(
    (): GraphStyleRules<{ kind: Kind }> => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ data }) => {
            const { shape, tone, radius } = looks[data!.kind]
            return {
              node: { shape, radius, ...look.tones[color ? tone : 'gray'] }
            }
          }
        }
      ]
    }),
    [look, color]
  )
  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={color}
            onChange={(event) => setColor(event.target.checked)}
          />
          Use colors too
        </label>
        <ul className="legend end">
          {Object.values(looks).map(({ shape, tone, name }) => (
            <li key={name}>
              <i
                style={{
                  color: look.tones[color ? tone : 'gray'].stroke,
                  background: look.tones[color ? tone : 'gray'].fill,
                  borderRadius:
                    shape === 'circle'
                      ? '50%'
                      : shape === 'rounded-rect'
                        ? 4
                        : 0,
                  rotate: shape === 'diamond' ? '45deg' : undefined
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="How to make pancakes"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
      />
    </>
  )
}
