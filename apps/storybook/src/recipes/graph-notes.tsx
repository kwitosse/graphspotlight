import type { RawGraph } from '@graphspotlight/core'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  createGraphAnnotations,
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphNotes,
  type GraphAnnotation,
  type GraphAnnotationAnchor,
  type GraphNoteState,
  type GraphNotesRef,
  type GraphNotesSort,
  type GraphNotesTexts,
  type GraphNoteType,
  type GraphRef
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useEffect, useRef, useState } from 'react'

const chain = (...ids: string[]) =>
  ids.slice(1).map((target, index) => ({
    id: `${ids[index]} to ${target}`,
    source: ids[index]!,
    target,
    directed: true
  }))

// An invented concert in a park.
const concert: RawGraph = {
  nodes: [
    'Permit',
    'Stage',
    'Power',
    'Sound',
    'Lights',
    'Tickets',
    'Posters',
    'Food stalls',
    'Security',
    'Soundcheck',
    'Doors open'
  ].map((id) => ({ id, label: id })),
  edges: [
    ...chain('Permit', 'Stage', 'Sound', 'Soundcheck', 'Doors open'),
    ...chain('Permit', 'Power', 'Lights', 'Soundcheck'),
    ...chain('Permit', 'Tickets', 'Security', 'Doors open'),
    ...chain('Tickets', 'Posters'),
    ...chain('Power', 'Food stalls', 'Doors open')
  ]
}

const types: readonly GraphNoteType[] = [
  { id: 'risk', name: 'Risk', color: '#b91c1c' },
  { id: 'question', name: 'Question', color: '#1d4ed8' },
  { id: 'idea', name: 'Idea', color: '#15803d' }
]
const day = (date: string) => Date.parse(`${date}T12:00:00Z`)
const notes: readonly GraphAnnotation[] = [
  {
    id: 'generator',
    text: 'The generator is booked twice on Saturday.',
    anchor: { type: 'node', id: 'Power' },
    screenOffset: { x: 0, y: -70 },
    type: 'risk',
    author: 'Mira',
    createdAt: day('2027-05-03')
  },
  {
    id: 'price',
    text: 'Do children pay?',
    anchor: { type: 'node', id: 'Tickets' },
    type: 'question',
    author: 'Jonas',
    createdAt: day('2027-05-04'),
    collapsed: true
  },
  {
    id: 'rain',
    text: 'Who decides when it rains?',
    anchor: { type: 'node', id: 'Tickets' },
    type: 'question',
    author: 'Mira',
    createdAt: day('2027-05-06'),
    collapsed: true
  },
  {
    id: 'cable',
    text: 'Cover the cable across the path.',
    anchor: { type: 'edge', id: 'Power to Food stalls' },
    type: 'risk',
    author: 'Aylin',
    createdAt: day('2027-05-05'),
    state: 'done',
    collapsed: true
  },
  {
    id: 'choir',
    text: 'The school choir could sing before the band.',
    anchor: { type: 'node', id: 'Soundcheck' },
    screenOffset: { x: 0, y: -70 },
    type: 'idea',
    author: 'Jonas',
    createdAt: day('2027-05-02')
  }
]
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 90 })

export function ConcertPlan() {
  // Your app keeps the notes, and can store `registry.capture()` as JSON.
  const [registry] = useState(() =>
    createGraphAnnotations({ version: 1, annotations: notes })
  )
  const [stored, setStored] = useState(notes.length)
  useEffect(
    () => registry.subscribe((state) => setStored(state.annotations.length)),
    [registry]
  )
  const panel = useRef<GraphNotesRef>(null)
  return (
    <>
      <button type="button" onClick={() => panel.current?.goTo('cable')}>
        Go to the cable
      </button>
      <Graph
        graph={concert}
        layout={layout}
        fitToViewOnLayout
        ariaLabel="Plan of a concert"
        style={{ width: '100%', height: 640 }}
      >
        <GraphNotes
          ref={panel}
          position="top-left"
          notes={registry}
          types={types}
          author="Mira"
          defaultOpen
        />
        <GraphContextMenu
          items={(item) => {
            const anchor: GraphAnnotationAnchor =
              item.type === 'canvas'
                ? { type: 'world', position: item.position }
                : {
                    type: item.type,
                    id: item.type === 'node' ? item.node.id : item.edge.id
                  }
            return [
              {
                label: 'Add a note',
                onSelect: () => panel.current?.add(anchor)
              }
            ]
          }}
        />
        <GraphControls position="bottom-right" />
      </Graph>
      <output aria-label="Stored notes">{stored} notes stored</output>
    </>
  )
}

const sorts: Record<GraphNotesSort, string> = {
  number: 'Nach Nummer',
  newest: 'Neueste zuerst',
  type: 'Nach Art',
  author: 'Nach Person'
}
const german: GraphNotesTexts = {
  title: 'Notizen',
  openCount: (count) => `${count} offen`,
  add: 'Notiz hinzufügen',
  at: (name) => `Bei ${name}`,
  atCenter: 'In der Mitte der Ansicht',
  text: 'Text',
  save: 'Speichern',
  cancel: 'Abbrechen',
  edit: 'Bearbeiten',
  remove: 'Löschen',
  removed: 'Notiz gelöscht',
  undo: 'Rückgängig',
  markDone: 'Erledigt',
  reopen: 'Wieder öffnen',
  shrink: 'Verkleinern',
  expand: 'Text zeigen',
  shrinkAll: 'Alle verkleinern',
  expandAll: 'Alle Texte zeigen',
  move: 'Verschieben',
  type: 'Art',
  allTypes: 'Alle Arten',
  noType: 'Ohne Art',
  state: 'Status',
  allStates: 'Offen und erledigt',
  open: 'Offen',
  done: 'Erledigt',
  sort: 'Sortierung',
  sorts,
  empty: 'Noch keine Notizen',
  noMatch: 'Keine passenden Notizen',
  hidden: 'ausgeblendet',
  missing: 'Nicht mehr im Graphen',
  more: 'Mehr zeigen'
}
const germanTypes = [
  { id: 'risk', name: 'Risiko', color: '#b91c1c' },
  { id: 'question', name: 'Frage', color: '#1d4ed8' },
  { id: 'idea', name: 'Idee', color: '#15803d' }
]
const germanDate = new Intl.DateTimeFormat('de', { dateStyle: 'medium' })
const onlyOpen: GraphNoteState = 'open'

const { theme } = createFjordTheme('dark')
/** Only to read, next to the graph, with open notes first and translated. */
export function ConcertPlanInGerman() {
  const [view, setView] = useState<GraphRef | null>(null)
  const [registry] = useState(() =>
    createGraphAnnotations({ version: 1, annotations: notes })
  )
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <Graph
        graph={concert}
        layout={layout}
        theme={theme}
        fitToViewOnLayout={{ padding: 72 }}
        onReady={setView}
        ariaLabel="Plan eines Konzerts"
        style={{ flex: '1 1 320px', height: 480 }}
      />
      <GraphNotes
        view={view}
        className="notes"
        style={{ flex: '0 1 288px' }}
        notes={registry}
        types={germanTypes}
        readOnly
        openGroups
        defaultOpen
        defaultState={onlyOpen}
        defaultSort="newest"
        formatTime={(time) => germanDate.format(time)}
        labels={german}
      />
    </div>
  )
}
