import {
  captureSavedView,
  createGraphEngine,
  parseSavedView,
  restoreSavedView,
  type GraphEngine,
  type GraphViewFilter,
  type SavedView,
  type SavedViewFilterCodec,
  type SavedViewOptions
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

interface Service {
  readonly team: 'Shop' | 'Data'
  readonly retired?: boolean
}
const services = [
  { id: 'web', label: 'Website', x: -120, y: 0, team: 'Shop' },
  { id: 'orders', label: 'Orders', x: 0, y: -40, team: 'Shop' },
  { id: 'stock', label: 'Stock', x: 0, y: 50, team: 'Shop' },
  { id: 'reports', label: 'Reports', x: 130, y: -40, team: 'Data' },
  { id: 'archive', label: 'Archive', x: 130, y: 50, team: 'Data' }
] as const
const links = ['web-orders', 'web-stock', 'orders-reports', 'stock-archive']

/** What your server returns, after its normal access check. */
const loadServices = (withStock: boolean) => {
  const nodes = services.filter(({ id }) => withStock || id !== 'stock')
  const ids = new Set<string>(nodes.map(({ id }) => id))
  return {
    nodes: nodes.map(({ id, label, x, y, team }) => ({
      id,
      label,
      position: { x, y },
      data: { team } satisfies Service
    })),
    edges: links
      .map((id) => ({
        id,
        source: id.split('-')[0]!,
        target: id.split('-')[1]!
      }))
      .filter(({ source, target }) => ids.has(source) && ids.has(target))
  }
}

/**
 * Stands in for your server. It stores a view behind a random reference and
 * gives it only to people who may read the graph. Someone without access gets
 * the same answer as for a reference that does not exist.
 */
export function createViewStore(readers: readonly string[]) {
  const views = new Map<string, string>()
  return {
    save(user: string, view: SavedView): string | null {
      if (!readers.includes(user)) return null
      const reference = crypto.randomUUID()
      views.set(reference, JSON.stringify(view))
      return reference
    },
    open(user: string, reference: string): string | null {
      return readers.includes(user) ? (views.get(reference) ?? null) : null
    }
  }
}

const teamFilter = (hiddenTeam: string): GraphViewFilter<Service> => ({
  id: 'team',
  kind: 'node-filter',
  enabled: true,
  predicate: (node) => node.data?.team !== hiddenTeam
})
const teamCodec: SavedViewFilterCodec<Service> = {
  id: 'team-v1',
  encode: () => 'Data',
  decode: (team) => teamFilter(String(team))
}
/** A filter that only newer versions of the app know. */
const newerCodec: SavedViewFilterCodec<Service> = {
  id: 'busy-v2',
  encode: () => null,
  decode: () => ({ id: 'busy', kind: 'node-filter', predicate: () => true })
}

const groups = [
  { id: 'fulfilment', label: 'Fulfilment', nodeIds: ['orders', 'stock'] }
]

function createSession(host: HTMLElement, withStock: boolean) {
  const engine = createGraphEngine<Service>({
    graph: loadServices(withStock),
    renderer: new CanvasGraphRenderer()
  })
  engine.setViewGroups({ groups, collapsedGroupIds: [] })
  engine.mount(host)
  return engine
}

/** Restores what this app and this graph still know, and names the rest. */
export function openSharedView(
  engine: GraphEngine<Service>,
  text: string,
  options: SavedViewOptions<Service>
): string[] {
  const view = parseSavedView(JSON.parse(text), options)
  const known = new Set(options.codecs?.map(({ id }) => id))
  const filters = view.filters.filter(({ codecId }) => known.has(codecId))
  const { missingNodeIds, missingEdgeIds } = restoreSavedView(
    engine,
    { ...view, filters },
    options
  )
  return [
    ...missingNodeIds.map((id) => `${id} is no longer in the graph.`),
    ...missingEdgeIds.map((id) => `The link ${id} is no longer in the graph.`),
    ...view.filters
      .filter((filter) => !filters.includes(filter))
      .map(({ id }) => `This version of the app has no filter "${id}".`)
  ]
}

export interface SharedView {
  readonly link: string
  readonly message: string
  readonly notes: readonly string[]
  readonly visible: readonly string[]
  readonly selected: readonly string[]
}

export function mountSharedView(
  sender: HTMLElement,
  recipient: HTMLElement,
  publish: (state: SharedView) => void
) {
  const store = createViewStore(['ana', 'ben'])
  const ana = createSession(sender, true)
  let ben: GraphEngine<Service> | undefined
  let reference = ''

  // Ana looks at the shop: one group closed, the data team hidden.
  ana.setViewFilters([
    teamFilter('Data'),
    { id: 'busy', kind: 'node-filter', predicate: () => true }
  ])
  ana.setViewGroups({ groups, collapsedGroupIds: ['fulfilment'] })
  ana.setInteractionState({
    ...ana.getInteractionState(),
    selectedNodeIds: ['web', 'stock']
  })
  ana.setViewport({ center: { x: -60, y: 0 }, zoom: 1.4 })

  const report = (message: string, notes: readonly string[] = []) =>
    publish({
      // Only the reference: no graph, no view and no permission.
      link: reference && `https://example.com/services#view=${reference}`,
      message,
      notes,
      visible:
        ben?.viewSnapshot().nodes.map(({ label, id }) => String(label ?? id)) ??
        [],
      selected: ben?.getInteractionState().selectedNodeIds.map(String) ?? []
    })
  report('Ana has not shared the view yet.')

  return {
    share() {
      const view = captureSavedView(ana, {
        codecs: [teamCodec, newerCodec],
        filterCodecIds: { team: teamCodec.id, busy: newerCodec.id }
      })
      reference = store.save('ana', view) ?? ''
      report('Ana copied the link.')
    },
    open(user: 'ben' | 'guest', data: 'same' | 'without stock' = 'same') {
      ben?.destroy()
      ben = undefined
      const text = store.open(user, reference)
      // The same answer for no access and for an unknown reference.
      if (text === null) return report('This view is not available.')
      ben = createSession(recipient, data === 'same')
      const notes = openSharedView(ben, text, { codecs: [teamCodec] })
      report('Ben sees the view of Ana.', notes)
    },
    destroy() {
      ana.destroy()
      ben?.destroy()
    }
  }
}
