import { useMemo, useState } from 'react'
import { shortestPath } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createTreeLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

// The id of each step spells the answers that lead to it: n = no, y = yes.
const steps = {
  start: 'Yellow leaves?',
  n: 'Brown tips?',
  nn: 'Drooping?',
  nnn: 'All good',
  nny: 'Water it',
  ny: 'Mist the leaves',
  y: 'Soggy soil?',
  yn: 'Pale new leaves?',
  ynn: 'Move to shade',
  yny: 'Feed it',
  yy: 'Water less'
}
type Step = keyof typeof steps
const graph = {
  nodes: Object.entries(steps).map(([id, label]) => ({ id, label })),
  edges: Object.keys(steps)
    .filter((id) => id !== 'start')
    .map((id) => ({
      id: 'to-' + id,
      source: id.slice(0, -1) || 'start',
      target: id,
      label: id.endsWith('y') ? 'yes' : 'no'
    }))
}
const snapshot = createGraphStore(graph).snapshot()
// Phones are tall, so the same drawing runs from top to bottom there.
const tall = window.innerWidth < 700
const layout = createTreeLayout({
  direction: tall ? 'TB' : 'LR',
  levelGap: tall ? 95 : 125,
  nodeGap: tall ? 30 : 45
})
const isQuestion = (id: unknown) => steps[id as Step].endsWith('?')

export function PlantDoctor() {
  const look = useLook()
  const [result, setResult] = useState<Step>('yy')

  const path = useMemo(() => shortestPath(snapshot, 'start', result)!, [result])
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'step',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[
                !path.includes(id) ? 'gray' : isQuestion(id) ? 'blue' : 'teal'
              ],
              shape: isQuestion(id)
                ? ('diamond' as const)
                : ('circle' as const),
              radius: isQuestion(id) ? 13 : 11
            }
          })
        }
      ],
      edges: [
        {
          id: 'step',
          appearance: (edge: {
            source: string | number
            target: string | number
          }) => {
            const taken =
              path.includes(edge.source) && path.includes(edge.target)
            return {
              edge: {
                shape: tall
                  ? ('curve-vertical' as const)
                  : ('curve-horizontal' as const),
                stroke: look.tones[taken ? 'blue' : 'gray'].stroke,
                strokeWidth: taken ? 4 : 1.5,
                opacity: taken ? 1 : 0.6
              }
            }
          }
        }
      ]
    }),
    [look, path]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Questions that find out what a plant needs"
        graph={graph}
        layout={layout}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onNodeClick={({ nodeId }) => {
          if (!isQuestion(nodeId)) setResult(nodeId as Step)
        }}
      />
      <p className="status" role="status">
        <strong>{steps[result]}.</strong>{' '}
        {path
          .slice(0, -1)
          .map((id, i) => {
            const yes = String(path[i + 1]).endsWith('y')
            return steps[id as Step] + (yes ? ' Yes.' : ' No.')
          })
          .join(' ')}
      </p>
    </>
  )
}
