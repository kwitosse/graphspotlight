import { useMemo, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const recipe = [
  'Feed the starter',
  'Mix',
  'Rest',
  'Add salt',
  'Fold',
  'First rise',
  'Shape',
  'Second rise',
  'Heat the oven',
  'Score',
  'Bake covered',
  'Bake open',
  'Cool',
  'Slice'
]
const tools = [
  'Scale',
  'Bowl',
  'Flour',
  'Water',
  'Jar',
  'Whisk',
  'Spatula',
  'Towel',
  'Timer',
  'Thermometer'
]
const graph = {
  nodes: [
    ...recipe.map((id) => card(id, { tool: false })),
    ...tools.map((id) => card(id, { tool: true }))
  ],
  edges: [
    ...recipe.slice(1).map((target, index) => ({
      id: `before ${target}`,
      source: recipe[index]!,
      target,
      directed: true
    })),
    ...tools.map((tool) => ({
      id: `needs ${tool}`,
      source: tool,
      target: 'Mix',
      directed: true
    }))
  ]
}
const rendererFactory = cardRenderer<{ tool: boolean }>()
const narrow = window.matchMedia('(max-width: 40rem)').matches
const wholeGraph = { padding: 28, extent: 'rendered' } as const

export function FoldLayers() {
  const look = useLook()
  const [rows, setRows] = useState(true)
  const [block, setBlock] = useState(true)

  const layout = useMemo(
    () =>
      createHierarchicalLayout({
        direction: narrow ? 'TB' : 'LR',
        rankSpacing: 50,
        nodeSpacing: narrow ? 24 : 30,
        mainPath: recipe,
        ...(rows && { maxLayersPerRow: narrow ? 8 : 5 }),
        ...(block && { maxLeavesPerLayer: narrow ? 2 : 4 })
      }),
    [rows, block]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'step',
          appearance: ({ data }: { data?: { tool: boolean } }) =>
            cardStyle(look.tones[data?.tool ? 'amber' : 'teal'])
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={rows}
            onChange={(event) => setRows(event.target.checked)}
          />
          Continue in the next {narrow ? 'column' : 'row'}
        </label>
        <label>
          <input
            type="checkbox"
            checked={block}
            onChange={(event) => setBlock(event.target.checked)}
          />
          Tools as a block
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Steps of baking bread and the tools for it"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {rows
          ? 'The recipe wraps like a text.'
          : 'The recipe is one long line, so everything gets small.'}
      </p>
    </>
  )
}
