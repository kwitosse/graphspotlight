import {
  attachGraphTable,
  createGraphEngine,
  startInitialLayout,
  type GraphTableHandle,
  type GraphTableOptions,
  type GraphTableTexts,
  type GraphTableValue
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Instrument {
  readonly family: string
  readonly players: number
  readonly solo?: boolean
}
// An invented orchestra. An edge says who sits next to whom.
const instruments: readonly [
  name: string,
  family: string,
  players: number,
  solo?: boolean
][] = [
  ['Violin', 'Strings', 24, true],
  ['Viola', 'Strings', 10],
  ['Cello', 'Strings', 8, true],
  ['Flute', 'Woodwinds', 3],
  ['Oboe', 'Woodwinds', 2, true],
  ['Horn', 'Brass', 4],
  ['Trumpet', 'Brass', 3],
  ['Timpani', 'Percussion', 1]
]
const neighbors: readonly [string, string][] = [
  ['Violin', 'Viola'],
  ['Viola', 'Cello'],
  ['Viola', 'Flute'],
  ['Flute', 'Oboe'],
  ['Flute', 'Horn'],
  ['Horn', 'Trumpet'],
  ['Trumpet', 'Timpani']
]
const german: GraphTableTexts = {
  nodes: 'Instrumente',
  name: 'Instrument',
  from: 'Von',
  to: 'Nach',
  label: 'Beschriftung',
  show: 'Zeigen',
  copy: 'Kopieren',
  save: 'Speichern',
  count: (shown, total) => `${shown} von ${total}`,
  copied: (rows) => `${rows} Zeilen kopiert`,
  notCopied: 'Der Browser hat das Kopieren nicht erlaubt.',
  selectAll: 'Alle auswählen',
  select: 'Auswählen',
  empty: 'Nichts zu sehen'
}
const yesOrNo = (value: GraphTableValue) => (value ? 'yes' : 'no')

/** The table behind the React component, for an app without React. */
export function mountOrchestra(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Instrument>()
  const engine = createGraphEngine<Instrument>({
    graph: {
      nodes: instruments.map(([name, family, players, solo]) => ({
        id: name,
        label: name,
        data: { family, players, solo }
      })),
      edges: neighbors.map(([source, target]) => ({
        id: `${source} and ${target}`,
        source,
        target
      }))
    },
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight
    })
  })
  engine.mount(surface)
  startInitialLayout(engine)
  const input = attachGraphInput(surface, engine, renderer)

  const options: GraphTableOptions<Instrument> = {
    nodeColumns: [
      { label: 'Instrument', value: (node) => node.label },
      { label: 'Family', value: (node) => node.data?.family },
      { label: 'Players', value: (node) => node.data?.players },
      {
        label: 'Solo',
        value: (node) => node.data?.solo ?? false,
        text: (node) => yesOrNo(node.data?.solo)
      }
    ],
    // Only the instruments, without a table of the edges.
    edgeColumns: false,
    defaultSort: { column: 'Players', direction: 'descending' },
    // The app can apply the selection itself.
    onSelectionChange(selection) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
      report(`${selection.selectedNodeIds.length} selected`)
    },
    onError: (error) => report(String(error))
  }
  const table: GraphTableHandle<Instrument> = attachGraphTable(
    element,
    engine,
    options
  )
  return {
    onlySoloists: () =>
      engine.showOnlyItems({
        nodeIds: instruments.flatMap(([name, , , solo]) => (solo ? [name] : []))
      }),
    // Without columns, they come from the data.
    translate: () =>
      table.update({ ...options, nodeColumns: undefined, labels: german }),
    destroy() {
      table()
      input()
      engine.destroy()
    }
  }
}
