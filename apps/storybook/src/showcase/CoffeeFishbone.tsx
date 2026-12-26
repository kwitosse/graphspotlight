import { useMemo, useState } from 'react'
import { createFishboneLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { card, cardRenderer, cardStyle } from './cards'
import { useLook } from './look'

const problem = 'Coffee tastes bitter'
const causes = {
  Beans: 'Roasted too dark, Bought months ago',
  Water: 'Too hot, Too much lime',
  Grinder: 'Set too fine, Old crumbs inside',
  Brewing: 'Takes too long, Too much coffee',
  Machine: 'Never cleaned, Old filter',
  Habits: 'Kept warm for hours, No scale'
}
type Cause = { of: string | null; kind: 'problem' | 'area' | 'cause' }
const nodes = [
  card<Cause>(problem, { of: null, kind: 'problem' }),
  ...Object.entries(causes).flatMap(([area, list]) => [
    card<Cause>(area, { of: problem, kind: 'area' }),
    ...list
      .split(', ')
      .map((cause) => card<Cause>(cause, { of: area, kind: 'cause' }))
  ])
]
const graph = {
  nodes,
  edges: nodes
    .slice(1)
    .map(({ id, data }) => ({ id, source: id, target: data.of! }))
}
const layout = createFishboneLayout<Cause>({ parentId: 'of' })
const rendererFactory = cardRenderer<Cause>()
// On a phone, start at the head and drag sideways.
const narrow = window.innerWidth < 700

export function CoffeeFishbone() {
  const look = useLook()
  const [checked, setChecked] = useState(['Too hot'])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'kind',
          appearance: ({ id, data }: { id: string | number; data?: Cause }) =>
            cardStyle(
              look.tones[
                data!.kind === 'problem'
                  ? 'red'
                  : data!.kind === 'area'
                    ? 'blue'
                    : checked.includes(String(id))
                      ? 'teal'
                      : 'gray'
              ]
            )
        }
      ],
      edges: [
        {
          id: 'plain',
          appearance: { edge: { strokeWidth: 2, arrow: { end: false } } }
        }
      ]
    }),
    [look, checked]
  )
  const count = nodes.filter(({ data }) => data.kind === 'cause').length
  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Possible causes for bitter coffee"
        graph={graph}
        layout={layout}
        rendererFactory={rendererFactory}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        interactive={{ drag: false, selection: false }}
        fitToViewOnLayout={narrow ? false : { padding: 20, extent: 'rendered' }}
        defaultViewport={
          narrow ? { zoom: 0.8, center: { x: 340, y: 0 } } : undefined
        }
        onNodeClick={({ nodeId, data }) => {
          const id = String(nodeId)
          if (data?.kind === 'cause')
            setChecked((all) =>
              all.includes(id) ? all.filter((it) => it !== id) : [...all, id]
            )
        }}
      />
      <p className="status" role="status">
        {checked.length} of {count} causes checked.
      </p>
    </>
  )
}
