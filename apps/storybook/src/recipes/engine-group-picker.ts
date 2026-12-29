import {
  attachGraphContextMenu,
  attachGraphGroupPicker,
  captureSavedView,
  createGraphEngine,
  getGroupMenuItems,
  restoreSavedView,
  startInitialLayout,
  type GraphGroupPickerHandle,
  type GraphGroupPickerOptions,
  type GraphGroupPickerTexts,
  type GraphOwnGroup,
  type SavedView
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Plant {
  readonly bed: string
  readonly sun: string
}

// Invented: plants that grow well next to each other.
const plants: readonly (readonly [string, string, string, string])[] = [
  ['Tomato', 'South', 'Full sun', 'Basil,Marigold'],
  ['Basil', 'South', 'Full sun', 'Pepper'],
  ['Pepper', 'South', 'Full sun', 'Carrot'],
  ['Marigold', 'North', 'Full sun', 'Bean'],
  ['Carrot', 'North', 'Half shade', 'Onion,Lettuce'],
  ['Onion', 'North', 'Half shade', 'Beet'],
  ['Lettuce', 'West', 'Half shade', 'Radish'],
  ['Radish', 'West', 'Half shade', 'Spinach'],
  ['Spinach', 'West', 'Shade', 'Bean'],
  ['Bean', 'West', 'Full sun', 'Beet'],
  ['Beet', 'North', 'Half shade', 'Lettuce']
]
const herbs: GraphOwnGroup = {
  id: 'pizza',
  label: 'Pizza',
  nodeIds: ['Tomato', 'Basil', 'Onion']
}
const german: GraphGroupPickerTexts = {
  groupBy: 'Gruppieren',
  thenBy: 'Dann nach',
  none: 'Nicht',
  openAll: 'Alle öffnen',
  closeAll: 'Alle schließen'
}

/** The control behind the React component, for an app without React. */
export function mountGarden(
  surface: HTMLElement,
  element: HTMLElement,
  report: (text: string) => void
) {
  const renderer = new CanvasGraphRenderer<Plant>()
  const engine = createGraphEngine<Plant>({
    graph: {
      nodes: plants.map(([id, bed, sun]) => ({
        id,
        label: id,
        data: { bed, sun }
      })),
      edges: plants.flatMap(([source, , , others]) =>
        others
          .split(',')
          .map((target) => ({ id: `${source}-${target}`, source, target }))
      )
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

  const options: GraphGroupPickerOptions<Plant> = {
    fields: [
      { label: 'Bed', nodeValue: ({ data }) => data?.bed },
      { label: 'Light', nodeValue: ({ data }) => data?.sun }
    ],
    onGroupingChange: ({ groupBy, ownGroups, ungrouped, names }) =>
      report(
        [
          ...groupBy,
          ...ownGroups.map(({ label }) => label),
          ...ungrouped.map((id) => `without ${id}`),
          ...Object.values(names)
        ].join(', ') || 'No groups'
      ),
    onError: (error) => report(String(error))
  }
  const picker: GraphGroupPickerHandle<Plant> = attachGraphGroupPicker(
    element,
    engine,
    options
  )
  const menu = attachGraphContextMenu(engine, {
    items: (target) => getGroupMenuItems(engine, target)
  })
  let saved: SavedView | null = null

  return {
    pizza() {
      const { ownGroups } = picker.getGrouping()
      picker.setGrouping({ ownGroups: ownGroups.length > 0 ? [] : [herbs] })
    },
    /** A saved view knows the groups, and which of them are closed. */
    save() {
      saved = captureSavedView(engine)
      report(`Saved with ${saved.grouping?.groups.length ?? 0} groups`)
    },
    restore: () => saved && restoreSavedView(engine, saved),
    translate: () => picker.update({ ...options, labels: german }),
    destroy() {
      picker()
      menu()
      input()
      engine.destroy()
    }
  }
}
