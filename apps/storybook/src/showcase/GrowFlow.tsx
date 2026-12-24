import { useEffect, useMemo, useRef, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

const narrow = window.matchMedia('(max-width: 40rem)').matches
const layout = createHierarchicalLayout({
  direction: narrow ? 'TB' : 'LR',
  rankSpacing: narrow ? 100 : 170,
  nodeSpacing: narrow ? 90 : 80
})
const calls = [
  ['Website', 'API'],
  ['API', 'Orders'],
  ['API', 'Accounts'],
  ['Orders', 'Database'],
  ['Accounts', 'Database']
]
/** Each service arrives with one call. Nobody says where it goes. */
const additions = [
  ['Mobile app', 'API'],
  ['Partners', 'API'],
  ['API', 'Search'],
  ['Orders', 'Payments'],
  ['Payments', 'Bank'],
  ['Support desk', 'Accounts'],
  ['Search', 'Search index'],
  ['Orders', 'Shipping'],
  ['Shipping', 'Parcel labels'],
  ['API', 'Audit log']
]
const known = new Set(calls.flat())
const wholeGraph = { padding: 32, extent: 'rendered', maxZoom: 1.1 } as const

export function GrowFlow() {
  const look = useLook()
  const view = useRef<GraphRef>(null)
  const [count, setCount] = useState(1)
  const graph = useMemo(() => {
    const edges = [...calls, ...additions.slice(0, count)]
    return {
      nodes: [...new Set(edges.flat())].map((id) => ({ id, label: id })),
      edges: edges.map(([source, target]) => ({
        id: `${source} ${target}`,
        source,
        target
      }))
    }
  }, [count])
  const [source, target] = additions[count - 1]
  const isCaller = !known.has(source) && known.has(target)
  const newest = isCaller ? source : target
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'service',
          when: () => true,
          appearance: { node: { ...look.tones.blue, radius: 16 } }
        },
        {
          id: 'newest',
          when: (node: { id: string | number }) => node.id === newest,
          appearance: { node: look.tones.amber }
        }
      ]
    }),
    [look, newest]
  )

  // The nodes stay where they are. Only the camera makes room for the new one.
  useEffect(() => {
    if (count > 1) view.current?.fitToView(wholeGraph)
  }, [count])

  return (
    <>
      <div className="toolbar">
        <button
          type="button"
          data-primary
          disabled={count === additions.length}
          onClick={() => setCount(count + 1)}
        >
          Add a service
        </button>
      </div>
      <Graph
        ref={view}
        className="surface"
        ariaLabel="Services and the services they call"
        graph={graph}
        layout={layout}
        // New nodes follow the direction that the arrows already have.
        graphUpdatePolicy="preserve"
        fitToViewOnLayout={wholeGraph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
      />
      <p className="status" role="status">
        {source} calls {target}, so{' '}
        {isCaller
          ? `it lands ${narrow ? 'above' : 'on the left'}`
          : `${target} lands ${narrow ? 'below' : 'on the right'}`}
        .
      </p>
    </>
  )
}
