import {
  attachGraphContextMenu,
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphStylePicker,
  captureSavedView,
  createGraphEngine,
  getHideMenuItems,
  restoreSavedView,
  startInitialLayout,
  type GraphEngineHiddenChangedEvent,
  type GraphFilterRanges,
  type GraphFilterTexts,
  type GraphHiddenNoteHandle,
  type GraphHiddenNoteOptions,
  type GraphHiddenNoteTexts,
  type GraphHideMenuTexts,
  type GraphStylePickerHandle,
  type GraphStylePickerOptions,
  type GraphStylePickerTexts,
  type GraphStyleValue,
  type SavedView
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Lake {
  depth: number
  country: string
}

// Lakes with invented depths. A line joins lakes that share a river.
const lakes: [name: string, country: string, depth: number][] = [
  ['Blue Lake', 'North', 12],
  ['Long Lake', 'North', 48],
  ['Round Lake', 'North', 95],
  ['Mill Lake', 'South', 7],
  ['Deep Lake', 'South', 210],
  ['Swan Lake', 'South', 33],
  ['Stone Lake', 'East', 150],
  ['Reed Lake', 'East', 4]
]
const rivers = [
  [0, 1],
  [1, 2],
  [2, 4],
  [4, 3],
  [4, 5],
  [5, 6],
  [6, 7],
  [2, 6]
]

const small: GraphFilterRanges = { Depth: [null, 50] }
const german: {
  filter: GraphFilterTexts
  note: GraphHiddenNoteTexts
  menu: GraphHideMenuTexts
  picker: GraphStylePickerTexts
} = {
  filter: { filter: 'Filtern', from: 'Von', to: 'Bis' },
  note: { hidden: (count) => `${count} ausgeblendet`, showAll: 'Alle zeigen' },
  menu: { hide: 'Ausblenden', showOnly: 'Nur das zeigen' },
  picker: { color: 'Farbe', size: 'Größe', none: 'Keine' }
}

/** The controls behind the React components, for an app without React. */
export function mountLakes(
  surface: HTMLElement,
  elements: { filter: HTMLElement; note: HTMLElement; picker: HTMLElement },
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Lake>()
  const engine = createGraphEngine<Lake>({
    graph: {
      nodes: lakes.map(([id, country, depth]) => ({
        id,
        label: id,
        data: { country, depth }
      })),
      edges: rivers.map(([from, to]) => ({
        id: `${from}-${to}`,
        source: lakes[from!]![0],
        target: lakes[to!]![0]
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

  const depthOf = (data?: Lake): GraphStyleValue => data?.depth
  const pickerOptions: GraphStylePickerOptions<Lake> = {
    fields: [
      { label: 'Depth', nodeValue: ({ data }) => depthOf(data) },
      { label: 'Country', nodeValue: ({ data }) => data?.country }
    ],
    defaultColorBy: 'Depth',
    onChoiceChange: ({ colorBy }) => report(`Color: ${colorBy ?? 'none'}`),
    onError: (error) => report(String(error))
  }
  const picker: GraphStylePickerHandle<Lake> = attachGraphStylePicker(
    elements.picker,
    engine,
    pickerOptions
  )
  const filter = attachGraphFilter<Lake, unknown>(elements.filter, engine, {
    facets: [
      { label: 'Depth', range: true, nodeValue: ({ data }) => data?.depth }
    ],
    onRangesChange: ({ Depth }) =>
      report(Depth ? `Depth: ${Depth[0] ?? 0} to ${Depth[1]}` : 'Every depth')
  })
  const noteOptions: GraphHiddenNoteOptions = {}
  const note: GraphHiddenNoteHandle = attachGraphHiddenNote(
    elements.note,
    engine,
    noteOptions
  )
  const menu = attachGraphContextMenu(engine, {
    items: (target) => getHideMenuItems(engine, target)
  })
  // The engine reports it too, also without the note.
  const stop = engine.onLifecycle(
    'hidden:changed',
    ({ type, snapshotVersion, hiddenItems }: GraphEngineHiddenChangedEvent) => {
      console.debug(type, snapshotVersion)
      report(`Hidden: ${hiddenItems.nodeIds.join(', ') || 'nothing'}`)
    }
  )
  let saved: SavedView | null = null

  return {
    toggleSmall() {
      const { Depth } = filter.getRanges()
      filter.setRanges(Depth ? {} : small)
    },
    onlySouth() {
      engine.showOnlyItems({
        nodeIds: lakes
          .filter(([, country]) => country === 'South')
          .map(([id]) => id)
      })
    },
    hideDeep: () => engine.hideItems({ nodeIds: ['Deep Lake'] }),
    undo: () => engine.canUndoHide() && engine.undoHide(),
    showAll: () => engine.showAllItems(),
    /** A saved view knows what is hidden. */
    save() {
      saved = captureSavedView(engine)
      const { nodeIds } = saved.hiddenItems ?? engine.getHiddenItems()
      report(`Saved with ${nodeIds.length} hidden`)
    },
    restore: () => saved && restoreSavedView(engine, saved),
    toggleColor() {
      const isDepth = picker.getChoice().colorBy === 'Depth'
      picker.setChoice({ colorBy: isDepth ? 'Country' : 'Depth' })
    },
    translate() {
      picker.update({ ...pickerOptions, labels: german.picker })
      note.update({ ...noteOptions, labels: german.note })
      menu.update({
        items: (target) => getHideMenuItems(engine, target, german.menu)
      })
    },
    destroy() {
      // Each part can also be removed on its own.
      picker()
      filter()
      note()
      menu()
      stop()
      input()
      engine.destroy()
    }
  }
}
