import type { GraphEngine } from '@graphspotlight/engine'
import {
  createGridLayout,
  createHierarchicalLayout,
  findLayoutRuleConflicts
} from '@graphspotlight/layouts'
import {
  Graph,
  GraphContextMenu,
  GraphControls,
  type GraphId,
  type GraphRef
} from '@graphspotlight/react'
import { useMemo, useRef, useState } from 'react'

// An invented bakery. Each line leads from an ingredient to what it becomes.
const recipes = `
Flour > Sourdough > Country loaf
Water > Sourdough > Baguette
Flour > Butter dough > Croissant
Butter > Butter dough > Cinnamon roll
Eggs > Sponge > Fruit tart
Sugar > Sponge > Birthday cake
Cream > Filling > Fruit tart
Sugar > Filling > Birthday cake`

const paths = recipes
  .trim()
  .split('\n')
  .map((line) => line.split(' > '))
const start = {
  nodes: [...new Set(paths.flat())].map((id) => ({ id, label: id })),
  edges: [
    ...new Set(
      paths.flatMap(([from, dough, product]) => [
        `${from} > ${dough}`,
        `${dough} > ${product}`
      ])
    )
  ].map((id) => {
    const [source, target] = id.split(' > ')
    return { id, source: source!, target: target!, directed: true }
  })
}
const extras = ['Pretzel', 'Brioche', 'Pizza', 'Waffle', 'Eclair', 'Strudel']
const doughs = ['Sourdough', 'Butter dough', 'Filling']
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 150 })
const layoutOptions = { animate: true }

export function Bakery() {
  const view = useRef<GraphRef>(null)
  const [pinned, setPinned] = useState<readonly GraphId[]>(['Sponge'])
  const [added, setAdded] = useState(0)
  const [marker, setMarker] = useState(true)
  const [conflicts, setConflicts] = useState<readonly string[]>([])

  const graph = useMemo(() => {
    const products = extras.slice(0, added)
    return {
      nodes: [...start.nodes, ...products.map((id) => ({ id, label: id }))],
      edges: [
        ...start.edges,
        ...products.map((id, index) => ({
          id: `new > ${id}`,
          source: doughs[index % doughs.length]!,
          target: id,
          directed: true
        }))
      ]
    }
  }, [added])
  const theme = useMemo(
    () => ({
      pin: marker && { position: 'top-right' as const, color: '#b45309' }
    }),
    [marker]
  )

  // Say so when the pins contradict the direction of the lines.
  const watchPins = (engine: GraphEngine | null) => {
    const check = () => {
      const { nodes, edges } = engine!.snapshot()
      const positions = nodes.flatMap(({ id, key, position }) =>
        position ? [{ id, key, position }] : []
      )
      const pins = { pinnedNodeIds: engine!.getPinnedNodeIds(), edges }
      setConflicts(
        findLayoutRuleConflicts(layout.options, positions, pins).map(
          ({ message }) => message
        )
      )
    }
    engine?.onLifecycle('layout:completed', check)
    engine?.onLifecycle('pins:changed', check)
  }

  return (
    <>
      <div className="catalog-controls">
        <button
          type="button"
          data-primary
          disabled={added === extras.length}
          onClick={() => setAdded(added + 1)}
        >
          Add a product
        </button>
        <button type="button" onClick={() => void view.current?.runLayout()}>
          Arrange again
        </button>
        <button
          type="button"
          disabled={pinned.length === 0}
          onClick={() => setPinned([])}
        >
          Unpin all
        </button>
        <label>
          <input
            type="checkbox"
            checked={marker}
            onChange={(event) => setMarker(event.target.checked)}
          />{' '}
          Show the pins
        </label>
      </div>
      <Graph
        ref={view}
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        layoutOptions={layoutOptions}
        pinnedNodeIds={pinned}
        pinOnDrag
        onPinnedNodesChange={setPinned}
        onReady={(view) => watchPins(view.getEngine())}
        theme={theme}
        ariaLabel="From ingredients to products"
        style={{ width: '100%', height: 560 }}
      >
        <GraphControls showMove position="bottom-right" />
        <GraphContextMenu
          items={(target) => {
            if (target.type !== 'node') return []
            const { id } = target.node
            return pinned.includes(id)
              ? [
                  {
                    label: 'Unpin',
                    onSelect: () =>
                      setPinned(pinned.filter((other) => other !== id))
                  }
                ]
              : [{ label: 'Pin', onSelect: () => setPinned([...pinned, id]) }]
          }}
        />
      </Graph>
      <output aria-label="Pinned">
        {pinned.length === 0 ? 'Nothing is pinned.' : pinned.join(', ')}
      </output>
      <output aria-label="Contradictions" style={{ display: 'block' }}>
        {conflicts.join(' ')}
      </output>
    </>
  )
}

// An invented allotment without a free spot between its beds.
const beds = Array.from({ length: 45 }, (_, index) => ({
  id: `bed-${index + 1}`,
  label: `Bed ${index + 1}`
}))
const rows = createGridLayout({ columns: 9, cellWidth: 74, cellHeight: 74 })
const gardenTheme = { node: { fill: '#15803d' } }
const wells = ['Well', 'Shed', 'Compost']

export function Allotment() {
  const [added, setAdded] = useState(0)
  const [round, setRound] = useState(0)
  const [makeRoom, setMakeRoom] = useState(true)
  const graph = useMemo(() => {
    const places = wells.slice(0, added)
    return {
      nodes: [...beds, ...places.map((id) => ({ id, label: id }))],
      edges: places.map((id, index) => ({
        id,
        source: `bed-${22 + index * 2}`,
        target: id,
        directed: false
      }))
    }
  }, [added])
  return (
    <>
      <div className="catalog-controls">
        <button
          type="button"
          data-primary
          disabled={added === wells.length}
          onClick={() => setAdded(added + 1)}
        >
          Build something
        </button>
        <button
          type="button"
          onClick={() => {
            setAdded(0)
            setRound(round + 1)
          }}
        >
          Start again
        </button>
        <label>
          <input
            type="checkbox"
            checked={makeRoom}
            onChange={(event) => setMakeRoom(event.target.checked)}
          />{' '}
          Move the beds aside
        </label>
      </div>
      <Graph
        key={round}
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={rows}
        makeRoom={makeRoom}
        pinnedNodeIds={['bed-1']}
        theme={gardenTheme}
        ariaLabel="Allotment"
        style={{ width: '100%', height: 480 }}
      />
    </>
  )
}

/** Your own cards draw their own marker. */
export function PinnedCards() {
  return (
    <Graph
      graph={{
        nodes: [
          { id: 'oven', label: 'Oven' },
          { id: 'shelf', label: 'Shelf' }
        ],
        edges: [{ source: 'oven', target: 'shelf', directed: true }]
      }}
      pinnedNodeIds={['oven']}
      renderNode={({ label, pinned }) => (
        <div
          style={{
            padding: '8px 12px',
            border: '1px solid #94a3b8',
            borderRadius: 8,
            background: '#fff',
            color: '#0f172a'
          }}
        >
          {pinned && '📌 '}
          {label}
        </div>
      )}
      ariaLabel="Bakery floor"
      style={{ width: '100%', height: 240 }}
    />
  )
}
