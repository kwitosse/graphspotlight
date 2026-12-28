import { createTreeLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphFilter,
  GraphHistory,
  GraphNeighborhood,
  GraphPathFinder,
  type GraphFilterFacet,
  type GraphHistoryChange,
  type GraphHistoryPart,
  type GraphHistoryRef,
  type GraphHistoryState,
  type GraphId,
  type GraphNeighborhoodFocus,
  type GraphPathFinderRef,
  type GraphRef
} from '@graphspotlight/react'
import { useRef, useState } from 'react'

interface Species {
  readonly status: 'common' | 'rare'
}
// A few animals. The status is invented.
const families: Record<string, readonly [name: string, rare?: true][]> = {
  Cats: [['Lion'], ['Lynx', true], ['Snow leopard', true]],
  Bears: [['Brown bear'], ['Giant panda', true], ['Polar bear']],
  Owls: [['Barn owl'], ['Snowy owl', true]],
  Ducks: [['Mallard'], ['Mandarin duck']]
}
const classes: Record<string, readonly string[]> = {
  Mammals: ['Cats', 'Bears'],
  Birds: ['Owls', 'Ducks']
}
const links = [
  ...Object.keys(classes).map((name) => ['Animals', name] as const),
  ...Object.entries(classes).flatMap(([name, parts]) =>
    parts.map((part) => [name, part] as const)
  ),
  ...Object.entries(families).flatMap(([name, species]) =>
    species.map(([animal]) => [name, animal] as const)
  )
]
const rare = new Set(
  Object.values(families)
    .flat()
    .filter(([, isRare]) => isRare)
    .map(([name]) => name)
)
const animals = {
  nodes: ['Animals', ...links.map(([, name]) => name)].map((id) => ({
    id,
    label: id,
    data: { status: rare.has(id) ? 'rare' : 'common' } as Species
  })),
  edges: links.map(([source, target]) => ({
    id: target,
    source,
    target,
    directed: true
  }))
}
const layout = createTreeLayout({ nodeGap: 40, levelGap: 90 })
const facets: GraphFilterFacet<Species>[] = [
  { label: 'Status', nodeValue: ({ data }) => data?.status }
]

const everything: GraphNeighborhoodFocus = {
  nodeId: null,
  steps: 1,
  direction: 'both'
}
const bears: GraphNeighborhoodFocus = {
  nodeId: 'Bears' as GraphId,
  steps: 1,
  direction: 'out'
}

export function AnimalTree() {
  const history = useRef<GraphHistoryRef>(null)
  const [{ nodeId, steps, direction }, setFocus] =
    useState<GraphNeighborhoodFocus>(everything)
  const [state, setState] = useState<GraphHistoryState | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  return (
    <>
      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}
      >
        <button
          type="button"
          onClick={() => setFocus(nodeId === null ? bears : everything)}
        >
          {nodeId === null ? 'Only bears' : 'All animals'}
        </button>
        <button
          type="button"
          onClick={() => setSaved(JSON.stringify(history.current?.getState()))}
        >
          Save the steps
        </button>
        <button
          type="button"
          disabled={saved === null}
          onClick={() => {
            const steps = JSON.parse(saved!) as GraphHistoryState
            history.current?.setState(steps)
            // Shows the graph as it was in that step.
            history.current?.goTo(steps.current)
          }}
        >
          Load them
        </button>
        <button type="button" onClick={() => history.current?.clear()}>
          Forget all steps
        </button>
      </div>
      <Graph
        graph={animals}
        layout={layout}
        collapsible
        ariaLabel="Animals"
        style={{ width: '100%', height: 600 }}
      >
        <GraphHistory
          position="top-left"
          ref={history}
          onHistoryChange={setState}
        />
        <GraphFilter facets={facets} />
        <GraphNeighborhood
          nodeId={nodeId}
          steps={steps}
          direction={direction}
          onFocusChange={setFocus}
        />
        <GraphControls />
      </Graph>
      <output aria-label="Current step">
        {state?.steps[state.current]?.name ?? 'Loading'}
      </output>
    </>
  )
}

/** Moving the camera is no step here. */
const parts: readonly GraphHistoryPart[] = ['groups', 'selection']
const german = {
  group: 'Verlauf',
  back: 'Zurück',
  forward: 'Vor',
  steps: 'Schritte',
  step: ({ part, action, names }: GraphHistoryChange) =>
    part === 'start'
      ? 'Anfang'
      : part === 'groups'
        ? `${names.join(', ')} ${action === 'on' ? 'geöffnet' : 'geschlossen'}`
        : action === 'off'
          ? 'Auswahl aufgehoben'
          : `${names.join(', ')} ausgewählt`
}

export function AnimalTreeInGerman() {
  return (
    <Graph
      graph={animals}
      layout={layout}
      collapsible
      ariaLabel="Tiere"
      style={{ width: '100%', height: 420 }}
    >
      <GraphHistory
        position="top-left"
        parts={parts}
        maxSteps={5}
        keys={false}
        labels={german}
      />
    </Graph>
  )
}

const row = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  margin: '12px 0'
} as const

/** Both controls sit next to the graph and get its view. */
export function AnimalTreeWithToolbar() {
  const [view, setView] = useState<GraphRef<Species> | null>(null)
  const history = useRef<GraphHistoryRef>(null)
  const finder = useRef<GraphPathFinderRef>(null)

  return (
    <>
      <div style={row}>
        <GraphPathFinder
          ref={finder}
          view={view}
          className="toolbar-item"
          style={{ zIndex: 1 }}
        />
        <GraphHistory
          ref={history}
          view={view}
          className="toolbar-item"
          style={{ zIndex: 1 }}
        />
        <button type="button" onClick={() => history.current?.back()}>
          One step back
        </button>
        <button type="button" onClick={() => history.current?.forward()}>
          One step forward
        </button>
        <button type="button" onClick={() => finder.current?.close()}>
          Close the path
        </button>
      </div>
      <Graph
        graph={animals}
        layout={layout}
        ariaLabel="Animals next to a toolbar"
        style={{ width: '100%', height: 420 }}
        onReady={setView}
      />
    </>
  )
}
