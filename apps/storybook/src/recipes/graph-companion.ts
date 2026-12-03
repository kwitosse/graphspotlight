import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration
} from '@graphspotlight/interactions'

export function mountGraphCompanion(
  container: HTMLElement,
  fixture: 'connections' | 'large',
  pageSize?: number
) {
  const extendedEndpoint = 'B, edge ID ab-primary'
  const nodes =
    fixture === 'connections'
      ? ['A', 'B', 'C', extendedEndpoint].map((id) => ({ id }))
      : Array.from({ length: 1000 }, (_, index) => ({
          id: `node-${index + 1}`
        }))
  const edges =
    fixture === 'connections'
      ? [
          {
            id: 'ab-primary',
            source: 'A',
            target: 'B',
            label: 'Supplies',
            directed: true
          },
          {
            id: 'ab-secondary',
            source: 'A',
            target: 'B',
            label: 'Supplies',
            directed: true
          },
          {
            id: 'ac',
            source: 'A',
            target: 'C',
            label: 'Supplies',
            directed: true
          },
          {
            id: 'ba',
            source: 'B',
            target: 'A',
            label: 'Supplies',
            directed: true
          },
          {
            id: 'extended-target',
            source: 'A',
            target: extendedEndpoint,
            label: 'Supplies',
            directed: true
          },
          {
            id: 'literal-ac',
            source: 'B',
            target: 'C',
            label: 'Supplies, from A to C',
            directed: true
          },
          {
            id: 'cb',
            source: 'C',
            target: 'B',
            label: 'Reports to',
            directed: true
          }
        ]
      : nodes.slice(1).map((node, index) => ({
          id: `link-${index + 1}`,
          source: nodes[index]!.id,
          target: node.id,
          label: `Link ${index + 1}`,
          directed: true
        }))

  const engine = createGraphEngine({ graph: { nodes, edges } })
  const exploration = createGraphExploration(engine, {
    subscribe(refresh) {
      const source = engine.onAny(refresh)
      const view = engine.onLifecycle('view:changed', refresh)
      return () => {
        source()
        view()
      }
    }
  })
  const attach = (size?: number) =>
    attachGraphCompanion(container, exploration, {
      pageSize: size
    })
  let detach = attach(pageSize)
  return {
    exploration,
    selectedEdgeIds: () => engine.getInteractionState().selectedEdgeIds,
    reverse() {
      const snapshot = engine.snapshot()
      engine.loadGraph({
        nodes: [...snapshot.nodes]
          .reverse()
          .map((node) => ({ ...node, position: node.position ?? undefined })),
        edges: [...snapshot.edges].reverse()
      })
    },
    hideSecond(hidden: boolean) {
      engine.setViewFilters(
        hidden
          ? [
              {
                id: 'hide-second-connection',
                kind: 'edge-filter',
                predicate: (edge) => edge.id !== 'ab-secondary'
              }
            ]
          : []
      )
    },
    removeTail() {
      engine.loadGraph({ nodes, edges: engine.snapshot().edges.slice(0, -24) })
    },
    remount(size?: number) {
      detach()
      detach = attach(size)
    },
    dispose() {
      detach()
      exploration.destroy()
      engine.destroy()
    }
  }
}
