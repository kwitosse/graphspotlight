import { computed, createApp, h, ref, shallowRef } from 'vue'
import {
  bridgeHiddenNodes,
  Graph,
  GraphResultList,
  type ExplorationTarget,
  type GraphExpose,
  type GraphResultListRow,
  type GraphResultListState,
  type GraphViewFilter
} from '@graphspotlight/vue'

interface Service {
  readonly team: 'Shop' | 'Storage'
}

const services = [
  { id: 'website', label: 'Website', x: -180, y: 0, team: 'Shop' },
  { id: 'cart', label: 'Cart', x: -60, y: -70, team: 'Shop' },
  { id: 'catalog', label: 'Catalog', x: -60, y: 70, team: 'Shop' },
  { id: 'stock', label: 'Stock', x: 70, y: 70, team: 'Storage' },
  { id: 'warehouse', label: 'Warehouse', x: 190, y: 0, team: 'Storage' }
] as const
const graph = {
  nodes: services.map(({ id, label, x, y, team }) => ({
    id,
    label,
    position: { x, y },
    data: { team } satisfies Service
  })),
  edges: [
    { source: 'website', target: 'cart' },
    { source: 'website', target: 'catalog' },
    { source: 'catalog', target: 'stock' },
    { source: 'stock', target: 'warehouse' }
  ]
}
const shopOnly: GraphViewFilter<Service>[] = [
  {
    id: 'shop',
    kind: 'node-filter',
    predicate: ({ data }) => data?.team === 'Shop'
  }
]
const noFilter: GraphViewFilter<Service>[] = []

export function mountServiceSearch(host: HTMLElement) {
  const app = createApp({
    setup() {
      const query = ref('')
      const onlyShop = ref(false)
      const view = shallowRef<GraphExpose<Service> | null>(null)

      const results = computed((): GraphResultListState => {
        const text = query.value.trim().toLowerCase()
        if (!text)
          return { status: 'idle', message: 'Type a service name.', rows: [] }
        const rows = services
          .filter(({ label }) => label.toLowerCase().includes(text))
          .map(({ id, label, team }): GraphResultListRow => {
            const available = !onlyShop.value || team === 'Shop'
            return {
              key: id,
              target: { type: 'node', nodeId: id },
              label,
              description: `Team ${team}`,
              available,
              unavailableReason: available ? null : 'Hidden by the filter'
            }
          })
        return {
          status: rows.length > 0 ? 'ready' : 'empty',
          message: `Found: ${rows.length}`,
          rows
        }
      })
      // The list only reports the row. What happens next is up to the app.
      const show = (target: ExplorationTarget) => {
        if (target.type !== 'node') return
        view.value?.setSelection({ selectedNodeIds: [target.nodeId] })
        view.value?.centerOnNode(target.nodeId)
      }

      return () => [
        h('label', [
          'Find a service ',
          h('input', {
            type: 'search',
            value: query.value,
            onInput: (event: Event) => {
              query.value = (event.target as HTMLInputElement).value
            }
          })
        ]),
        ' ',
        h('label', [
          h('input', {
            type: 'checkbox',
            checked: onlyShop.value,
            onChange: (event: Event) => {
              onlyShop.value = (event.target as HTMLInputElement).checked
            }
          }),
          ' Only team Shop'
        ]),
        h(GraphResultList, {
          state: results.value,
          label: 'Services',
          onActivate: show
        }),
        h(Graph, {
          ref: view as never,
          graph,
          viewFilters: onlyShop.value ? shopOnly : noFilter,
          // Services that are linked through hidden ones stay connected.
          viewProjection: bridgeHiddenNodes(),
          ariaLabel: 'Service map',
          style: 'height: 300px'
        })
      ]
    }
  })
  app.mount(host)
  return () => app.unmount()
}
