import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'

/** A searchable list with one radio button per service. */
export function mountSingleChoiceList(
  container: HTMLElement,
  onSelect: (id: string) => void
) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', data: { team: 'Platform' } },
        { id: 'orders', label: 'Orders', data: { team: 'Shop' } },
        { id: 'payments', label: 'Payments', data: { team: 'Billing' } }
      ],
      edges: [{ id: 'e1', source: 'gateway', target: 'orders' }]
    }
  })
  const exploration = createGraphExploration(engine, {
    singleSelection: true,
    nodeText: (node) => node.data?.team ?? '',
    edgeFilter: () => false,
    subscribe: (refresh) => engine.onAny(refresh)
  })
  const stop = exploration.subscribe(() =>
    onSelect(engine.getInteractionState().selectedNodeIds.join(', '))
  )
  const detach = attachGraphCompanion(container, exploration, {
    label: 'Services',
    searchLabel: 'Find a service or team',
    compact: true
  })
  return () => {
    detach()
    stop()
    exploration.destroy()
    engine.destroy()
  }
}
