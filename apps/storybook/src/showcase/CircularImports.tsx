import { useMemo, useState } from 'react'
import { analyzeDependencies } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

const modules = {
  App: [-215, 0],
  Cart: [-105, -65],
  Checkout: [10, -90],
  Payment: [-25, 12],
  Pages: [-115, 60],
  Search: [-5, 102],
  Auth: [95, 45],
  User: [185, 95],
  Api: [195, 0],
  Logger: [110, -65],
  Config: [285, -35]
} as const
const imports = {
  App: 'Cart Pages',
  Cart: 'Checkout',
  Checkout: 'Payment Logger',
  Payment: 'Cart Auth',
  Pages: 'Search',
  Search: 'Auth',
  Auth: 'User',
  User: 'Api',
  Api: 'Auth Config',
  Logger: 'Config'
}

// Phones are tall, so the same drawing runs from top to bottom there.
const tall = window.innerWidth < 700
const nodes = Object.entries(modules).map(([id, [x, y]]) => ({
  id,
  label: id,
  position: tall ? { x: -y * 1.5, y: x * 1.1 } : { x, y }
}))
const edges = Object.entries(imports).flatMap(([source, targets]) =>
  targets
    .split(' ')
    .map((target) => ({ id: source + ' > ' + target, source, target }))
)
const graph = { nodes, edges }

export function ModuleLoops() {
  const look = useLook()
  const [removed, setRemoved] = useState<readonly (string | number)[]>([])

  const { cyclicComponents, cyclicEdgeIds } = useMemo(() => {
    const kept = edges.filter(({ id }) => !removed.includes(id))
    return analyzeDependencies(
      createGraphStore({ nodes, edges: kept }).snapshot()
    )
  }, [removed])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'loop',
          appearance: ({ id }: { id: string | number }) => ({
            node: {
              ...look.tones[
                cyclicComponents.some((loop) => loop.includes(id))
                  ? 'red'
                  : 'blue'
              ],
              radius: 13
            }
          })
        }
      ],
      edges: [
        {
          id: 'loop',
          when: ({ id }: { id: string | number }) => cyclicEdgeIds.includes(id),
          appearance: {
            edge: { stroke: look.tones.red.stroke, strokeWidth: 4 }
          }
        },
        {
          id: 'removed',
          when: ({ id }: { id: string | number }) => removed.includes(id),
          appearance: { edge: { strokeDash: [4, 6], opacity: 0.5 } }
        }
      ]
    }),
    [look, cyclicComponents, cyclicEdgeIds, removed]
  )

  return (
    <>
      <Graph
        className="surface"
        ariaLabel="Which module imports which"
        graph={graph}
        layout={null}
        theme={look.theme}
        styleRules={styleRules}
        interactive={{ selection: false, drag: false }}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
        onEdgeClick={({ edgeId }) =>
          setRemoved((ids) =>
            ids.includes(edgeId)
              ? ids.filter((id) => id !== edgeId)
              : [...ids, edgeId]
          )
        }
      />
      <p className="status" role="status">
        {cyclicComponents.length === 0
          ? 'No loops left. Every module can load in order.'
          : cyclicComponents.length +
            (cyclicComponents.length === 1 ? ' loop: ' : ' loops: ') +
            cyclicComponents.map((loop) => loop.join(', ')).join(' and ')}
      </p>
    </>
  )
}
