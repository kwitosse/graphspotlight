import {
  Graph,
  GraphControls,
  GraphHistory,
  GraphLayoutPicker,
  type GraphLayoutChoice,
  type GraphLayoutName,
  type GraphLayoutPickerRef,
  type GraphLayoutPickerTexts,
  type GraphRef
} from '@graphspotlight/react'
import { createFjordTheme } from '@graphspotlight/renderer'
import { useRef, useState } from 'react'

// The parts of an invented newspaper, from the news to the reader.
const links = [
  ['Reporters', 'News desk'],
  ['Agencies', 'News desk'],
  ['Photographers', 'Picture desk'],
  ['News desk', 'Editors'],
  ['Picture desk', 'Editors'],
  ['Editors', 'Fact check'],
  ['Fact check', 'Editors'],
  ['Editors', 'Page design'],
  ['Picture desk', 'Page design'],
  ['Advertising', 'Page design'],
  ['Page design', 'Print shop'],
  ['Editors', 'Website'],
  ['Print shop', 'Delivery'],
  ['Print shop', 'Archive'],
  ['Website', 'Archive'],
  ['Website', 'Newsletter'],
  ['Delivery', 'Kiosks'],
  ['Delivery', 'Subscribers'],
  ['Newsletter', 'Subscribers']
]
const newspaper = {
  nodes: [...new Set(links.flat())].map((id) => ({ id, label: id })),
  edges: links.map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

const KEY = 'layout of the newspaper'

export function NewspaperLayouts() {
  const picker = useRef<GraphLayoutPickerRef>(null)
  const [stored] = useState(() => localStorage.getItem(KEY))
  const [choice, setChoice] = useState(stored)
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => void picker.current?.setChoice('left-right')}
        >
          Show the way of the news
        </button>
        <button
          type="button"
          onClick={() =>
            void picker.current?.setChoice(picker.current.getChoice())
          }
        >
          Arrange again
        </button>
      </div>
      <Graph
        graph={newspaper}
        ariaLabel="A newspaper"
        style={{ width: '100%', height: 600 }}
      >
        <GraphLayoutPicker
          ref={picker}
          position="top-left"
          defaultOpen
          defaultChoice={stored}
          onChoiceChange={(next) => {
            setChoice(next)
            if (next === null) localStorage.removeItem(KEY)
            else localStorage.setItem(KEY, next)
          }}
        />
        <GraphHistory />
        <GraphControls position="bottom-right" />
      </Graph>
      <output aria-label="Stored layout">{choice ?? 'Original'}</output>
    </>
  )
}

/** Your own layout loads when someone chooses it, like the others. */
const alphabet: GraphLayoutChoice = {
  id: 'alphabet',
  label: 'Alphabet',
  hint: 'Zum Nachschlagen',
  icon: 'M4 5h16v2H4zM4 11h16v2H4zM4 17h10v2H4z',
  layout: async () => {
    const { createGridLayout } = await import('@graphspotlight/layouts')
    const grid = createGridLayout({
      columns: 4,
      cellWidth: 150,
      cellHeight: 90
    })
    return {
      name: 'alphabet',
      run: (input) =>
        grid.run({
          ...input,
          nodes: [...input.nodes].sort((a, b) =>
            a.label!.localeCompare(b.label!)
          )
        })
    }
  }
}
const layouts: readonly (GraphLayoutName | GraphLayoutChoice)[] = [
  'top-down',
  'rings',
  alphabet
]
const german: GraphLayoutPickerTexts = {
  title: 'Anordnung',
  original: 'Ursprung',
  originalHint: 'Wie der Graph vorher aussah',
  arranging: 'Ordnet an …',
  names: { 'top-down': 'Von oben nach unten', rings: 'Ringe' },
  hints: {
    'top-down': 'Folgt den Pfeilen',
    rings: 'Abstand zum gewählten Knoten'
  }
}
const slowly = { animate: { durationMs: 900 }, fitToView: true }
const { theme } = createFjordTheme('dark')

/** Next to the graph, translated, with a layout of the app in the list. */
export function NewspaperInGerman() {
  const [view, setView] = useState<GraphRef | null>(null)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <Graph
        graph={newspaper}
        theme={theme}
        onReady={setView}
        ariaLabel="Eine Zeitung"
        style={{ flex: '1 1 320px', height: 480 }}
      />
      <GraphLayoutPicker
        view={view}
        className="layouts"
        style={{ flex: '0 1 256px' }}
        layouts={layouts}
        layoutOptions={slowly}
        labels={german}
        defaultOpen
      />
    </div>
  )
}
