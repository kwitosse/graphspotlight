import {
  Graph,
  GraphControls,
  GraphFilter,
  GraphHistory,
  GraphSavedViews,
  type GraphFilterFacet,
  type GraphNamedView,
  type GraphRef,
  type GraphSavedViewsRef,
  type GraphSavedViewsTexts
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useRef, useState } from 'react'

interface Part {
  readonly kind: 'Room' | 'Machine' | 'Sensor'
}
// An invented bakery.
const rooms: Record<string, readonly string[]> = {
  Storage: ['Silo', 'Cold room', 'Scale'],
  Bakery: ['Mixer', 'Proofer', 'Oven', 'Oven sensor'],
  Shop: ['Counter', 'Till', 'Coffee machine'],
  Delivery: ['Packing', 'Van', 'Van tracker']
}
const machines = new Set(['Mixer', 'Proofer', 'Oven', 'Till', 'Coffee machine'])
const sensors = new Set(['Scale', 'Oven sensor', 'Van tracker'])
const links = [
  ['Silo', 'Scale'],
  ['Scale', 'Mixer'],
  ['Cold room', 'Mixer'],
  ['Mixer', 'Proofer'],
  ['Proofer', 'Oven'],
  ['Oven sensor', 'Oven'],
  ['Oven', 'Counter'],
  ['Oven', 'Packing'],
  ['Counter', 'Till'],
  ['Coffee machine', 'Counter'],
  ['Cold room', 'Coffee machine'],
  ['Packing', 'Van'],
  ['Van tracker', 'Van']
]
const bakery = {
  nodes: Object.values(rooms)
    .flat()
    .map((id) => ({
      id,
      label: id,
      data: {
        kind: machines.has(id) ? 'Machine' : sensors.has(id) ? 'Sensor' : 'Room'
      } as Part
    })),
  edges: links.map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}
const groups = Object.entries(rooms).map(([id, nodeIds]) => ({
  id,
  label: id,
  nodeIds
}))
const facets: GraphFilterFacet<Part>[] = [
  { label: 'Kind', nodeValue: ({ data }) => data?.kind }
]

const KEY = 'views of the bakery'
/** Where your app keeps them. This can also be your server. */
function readStored(): readonly GraphNamedView[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function BakeryViews() {
  const panel = useRef<GraphSavedViewsRef>(null)
  const [stored] = useState(readStored)
  const [views, setViews] = useState(stored)
  const openLast = () => {
    const last = panel.current?.getViews().at(-1)
    if (last) panel.current?.open(last.id)
  }
  const size = JSON.stringify(views.map(({ view }) => view)).length
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" onClick={() => panel.current?.save()}>
          Save without asking for a name
        </button>
        <button type="button" onClick={openLast}>
          Open the newest view
        </button>
        <button type="button" onClick={() => panel.current?.setViews([])}>
          Forget all views
        </button>
      </div>
      <Graph
        graph={bakery}
        groups={groups}
        fitToViewOnLayout
        ariaLabel="A bakery"
        style={{ width: '100%', height: 600 }}
      >
        <GraphSavedViews
          ref={panel}
          position="top-left"
          defaultViews={stored}
          onViewsChange={(next) => {
            setViews(next)
            localStorage.setItem(KEY, JSON.stringify(next))
          }}
          defaultOpen
        />
        <GraphFilter facets={facets} />
        <GraphHistory />
        <GraphControls position="bottom-right" />
      </Graph>
      <output aria-label="Stored views">
        {views.map(({ name }) => name).join(', ') || 'No views stored'}
      </output>
      {views.length > 0 && <p>They take {(size / 1000).toFixed(1)} KB.</p>}
    </>
  )
}

const german: GraphSavedViewsTexts = {
  title: 'Ansichten',
  save: 'Ansicht speichern',
  name: 'Name',
  newName: (number) => `Ansicht ${number}`,
  confirm: 'Speichern',
  cancel: 'Abbrechen',
  update: 'Aktualisieren',
  rename: 'Umbenennen',
  remove: 'Löschen',
  opened: (name) => `${name} geöffnet`,
  saved: (name) => `${name} gespeichert`,
  removed: (name) => `${name} gelöscht`,
  undo: 'Rückgängig',
  back: 'Zurück',
  empty: 'Speichere, wie der Graph jetzt aussieht, und komm später zurück.'
}
const { theme } = createFjordTheme('dark')

/** Next to the graph, translated, and without moving nodes. */
export function BakeryViewsInGerman() {
  const [view, setView] = useState<GraphRef<Part> | null>(null)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <Graph
        graph={bakery}
        groups={groups}
        theme={theme}
        fitToViewOnLayout
        onReady={setView}
        ariaLabel="Eine Bäckerei"
        style={{ flex: '1 1 320px', height: 480 }}
      />
      <GraphSavedViews
        view={view}
        className="views"
        style={{ flex: '0 1 256px' }}
        positions={false}
        defaultOpen
        labels={german}
      />
    </div>
  )
}
