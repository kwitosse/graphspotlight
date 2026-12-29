import { useRef, useState } from 'react'
import {
  Graph,
  GraphContextMenu,
  GraphDetails,
  GraphFilter,
  GraphNeighborhood,
  GraphPanel,
  GraphSearch,
  type GraphContextMenuProps,
  type GraphDetailsProps,
  type GraphFilterHidden,
  type GraphFilterProps,
  type GraphId,
  type GraphItem,
  type GraphMenuEntry,
  type GraphRef,
  type GraphSearchProps
} from '@graphspotlight/react'

interface Plant {
  latin: string
  months: string[]
}
interface Pair {
  effect: 'good' | 'bad'
}

// Which vegetables grow well next to each other.
const graph = {
  nodes: [
    { id: 'tomate', label: 'Tomate', latin: 'Solanum lycopersicum', at: 'Mai' },
    { id: 'moehre', label: 'Möhre', latin: 'Daucus carota', at: 'März April' },
    { id: 'zwiebel', label: 'Zwiebel', latin: 'Allium cepa', at: 'März' },
    { id: 'erbse', label: 'Erbse', latin: 'Pisum sativum', at: 'April' },
    { id: 'kohl', label: 'Kohl', latin: 'Brassica oleracea', at: 'April Mai' }
  ].map(({ id, label, latin, at }) => ({
    id,
    label,
    data: { latin, months: at.split(' ') } satisfies Plant
  })),
  edges: [
    ['moehre', 'zwiebel', 'good'],
    ['tomate', 'moehre', 'good'],
    ['tomate', 'kohl', 'bad'],
    ['erbse', 'moehre', 'good'],
    ['erbse', 'zwiebel', 'bad'],
    ['erbse', 'kohl', 'good']
  ].map(([source, target, effect]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    label: effect === 'good' ? 'mag' : 'meidet',
    data: { effect } as Pair
  }))
}

const search: GraphSearchProps<Plant, Pair> = {
  position: 'static',
  // Also find what stands on the lines.
  edges: true,
  maxResults: 4,
  zoom: 1.5,
  searchText: (item) => (item.type === 'node' ? item.node.data!.latin : ''),
  labels: {
    search: 'Gemüse suchen',
    noResults: 'Nichts gefunden',
    hidden: 'ausgeblendet',
    results: (count) => `${count} Treffer`
  }
}

const filter: GraphFilterProps<Plant, Pair> = {
  position: 'static',
  facets: [
    // A plant with several months shows while one of them is on.
    {
      id: 'month',
      label: 'Aussaat',
      nodeValue: ({ data }) => data?.months
    },
    {
      id: 'effect',
      label: 'Nachbarschaft',
      edgeValue: ({ data }) => data?.effect,
      formatValue: (value) => (value === 'good' ? 'Gut' : 'Schlecht')
    }
  ],
  labels: { filter: 'Auswahl', hidden: (count) => `${count} aus` }
}

const details: GraphDetailsProps<Plant, Pair> = {
  position: 'bottom-right',
  labels: { close: 'Schließen', connections: 'Nachbarn' },
  children: (item) =>
    item.type === 'node' ? <em>{item.node.data!.latin}</em> : null
}

const latinName: GraphContextMenuProps<Plant, Pair>['children'] = (target) =>
  target.type === 'node' && <em>{target.node.data!.latin}</em>
const menuLabels: GraphContextMenuProps['labels'] = { canvas: 'Beet' }

export function GardenNeighbors() {
  const view = useRef<GraphRef<Plant, Pair>>(null)
  const [shown, setShown] = useState('Nichts')
  // An app would keep this in the address or in localStorage.
  const [hidden, setHidden] = useState<GraphFilterHidden>({ effect: ['bad'] })

  const name = (item: GraphItem<Plant, Pair> | null) =>
    setShown(
      (item?.type === 'node' ? item.node.label : item?.edge.label) ?? 'Nichts'
    )
  const showAll: GraphMenuEntry = {
    label: 'Alles zeigen',
    onSelect: () => view.current?.fitToView()
  }

  return (
    <>
      <Graph
        ref={view}
        graph={graph}
        ariaLabel="Gute und schlechte Nachbarn im Beet"
        style={{ width: '100%', height: 480 }}
      >
        {/* An open list covers the details. */}
        <GraphPanel position="top-left" style={{ zIndex: 102 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <GraphSearch {...search} />
            <GraphFilter
              {...filter}
              defaultHidden={hidden}
              onHiddenChange={setHidden}
            />
          </div>
        </GraphPanel>
        <GraphDetails {...details} onItemChange={name} />
        <GraphContextMenu
          labels={menuLabels}
          items={(target) => (target.type === 'canvas' ? [showAll] : [])}
        />
      </Graph>
      <output aria-label="Shown item">{shown}</output>{' '}
      <output aria-label="Saved filter">{JSON.stringify(hidden)}</output>
    </>
  )
}

// Outside the graph, each part needs its view. It then stays where you put it.
const row = { marginBottom: 8 }

export function GardenSidebar() {
  const [view, setView] = useState<GraphRef<Plant, Pair> | null>(null)
  const [focus, setFocus] = useState<GraphId | null>(null)
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <Graph
        graph={graph}
        onReady={setView}
        ariaLabel="Beet mit Seitenleiste"
        style={{ flex: 1, height: 360 }}
      />
      <aside style={{ width: 220 }}>
        <GraphSearch {...search} view={view} className="search" style={row} />
        <GraphFilter {...filter} view={view} className="filter" style={row} />
        <GraphDetails {...details} view={view} className="plant" style={row} />
      </aside>
      <GraphContextMenu
        view={view}
        items={(target) =>
          target.type === 'node'
            ? [
                {
                  label: 'Nur Nachbarn hervorheben',
                  onSelect: () => setFocus(target.node.id)
                }
              ]
            : [{ label: 'Alle zeigen', onSelect: () => setFocus(null) }]
        }
      >
        {latinName}
      </GraphContextMenu>
      <GraphNeighborhood
        view={view}
        nodeId={focus}
        others="fade"
        fitToView={false}
      />
    </div>
  )
}
