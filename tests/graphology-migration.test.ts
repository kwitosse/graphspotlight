import { describe, expect, it, vi } from 'vitest'
import Graphology, { DirectedGraph } from 'graphology'
import { createGraphEngine } from '@graphspotlight/engine'
import type { GraphRenderer, RenderSnapshot } from '@graphspotlight/renderer'

import {
  adoptGraphology,
  handBackToGraphology,
  sigmaDisplayRules
} from '../docs/recipes/graphology-migration'
import { createServiceGraph } from '../docs/recipes/graphology-service-graph'

type Attributes = Readonly<Record<string, unknown>>

// Each edge as Graphology reports it: key, endpoints, direction, attributes.
function edgeRows(graph: Graphology) {
  return graph.mapEdges(
    (key, attributes, source, target, _s, _t, undirected) => ({
      key,
      source,
      target,
      undirected,
      attributes
    })
  )
}
function nodeRows(graph: Graphology) {
  return graph.mapNodes((key, attributes) => ({ key, attributes }))
}

describe('Graphology to Graphora migration guide', () => {
  it('keeps IDs, endpoints, direction and domain data when adopting the service graph', () => {
    const source = createServiceGraph()
    const { store, graphAttributeKeysExcluded } = adoptGraphology(source)
    const snapshot = store.snapshot()

    expect(snapshot.nodes.map((node) => node.id)).toEqual(source.nodes())
    expect(snapshot.edges.map((edge) => edge.id)).toEqual(source.edges())
    expect(
      snapshot.edges.map((edge) => [edge.source, edge.target, edge.directed])
    ).toEqual(
      source.mapEdges((_key, _attributes, s, t, _sa, _ta, undirected) => [
        s,
        t,
        !undirected
      ])
    )

    const orders = store.getNode('orders')!
    expect(orders.label).toBe('Orders')
    expect(orders.position).toEqual({ x: 160, y: 120 })
    expect(orders.attributes).toMatchObject({
      tier: 'core',
      owner: { team: 'Commerce', oncall: 'commerce-oncall' }
    })
    expect(orders.data).toEqual(source.getNodeAttributes('orders'))
    // Detached capture: later Graphology edits do not reach the store.
    source.mergeNodeAttributes('orders', { tier: 'edge' })
    expect(store.getNode('orders')!.attributes.tier).toBe('core')

    // Parallel keyed calls, undirected replication and the retry loop survive.
    expect(
      store
        .getEdges()
        .filter(
          (edge) => edge.source === 'orders' && edge.target === 'payments'
        )
        .map((edge) => [edge.id, edge.label])
    ).toEqual([
      ['orders-payments-authorize', 'authorize'],
      ['orders-payments-refund', 'refund']
    ])
    expect(store.getEdge('orders-db-replication')!.directed).toBe(false)
    expect(store.getEdge('payments-retry')).toMatchObject({
      source: 'payments',
      target: 'payments',
      directed: true
    })

    // Documented losses: graph-level metadata and missing layout positions.
    expect(graphAttributeKeysExcluded).toBe(2)
    expect(store.getNode('ledger')!.position).toBeNull()
  })

  it('round-trips nodes, edges and attributes into a fresh Graphology instance', () => {
    const source = createServiceGraph()
    const { store } = adoptGraphology(source)
    const { graph, report } = handBackToGraphology(store)

    expect(nodeRows(graph)).toEqual(nodeRows(source))
    expect(edgeRows(graph)).toEqual(edgeRows(source))
    expect(graph.order).toBe(source.order)
    expect(graph.size).toBe(source.size)

    // The original attribute objects were kept as Graphora `data`; the export
    // projects attributes, label and position instead and reports the omission.
    expect(report).toMatchObject({
      nodes: source.order,
      edges: source.size,
      nodeDataOmitted: source.order,
      edgeDataOmitted: source.size
    })
    // Graph-level attributes are not part of a Graphora snapshot.
    expect(graph.getAttributes()).toEqual({})
    expect(source.getAttributes()).toEqual({
      name: 'checkout',
      exportedBy: 'service-catalog'
    })
  })

  it('returns a typed Graphology graph as a mixed multigraph with the same directed edges', () => {
    const source = new DirectedGraph()
    source.addNode('a', { label: 'A', x: 0, y: 0 })
    source.addNode('b', { label: 'B', x: 1, y: 1 })
    source.addEdgeWithKey('ab', 'a', 'b', { weight: 2 })
    const { graph } = handBackToGraphology(adoptGraphology(source).store)

    expect([graph.type, graph.multi, graph.allowSelfLoops]).toEqual([
      'mixed',
      true,
      true
    ])
    expect(graph.isDirected('ab')).toBe(true)
    expect(edgeRows(graph)).toEqual(edgeRows(source))
  })

  it('rejects attribute values that are not plain JSON instead of copying them', () => {
    const source = createServiceGraph()
    source.setNodeAttribute('orders', 'deployedAt', new Date(0))
    expect(() => adoptGraphology(source)).toThrow()
  })

  it('maps Sigma display keys to Graphora appearance only through style rules', () => {
    let frame: RenderSnapshot<Attributes, Attributes> | undefined
    const renderer: GraphRenderer<Attributes, Attributes> = {
      mount: vi.fn(),
      unmount: vi.fn(),
      resize: vi.fn(),
      render: vi.fn((snapshot: RenderSnapshot<Attributes, Attributes>) => {
        frame = snapshot
      }),
      pick: vi.fn(() => null)
    }
    const { graph } = adoptGraphology(createServiceGraph())
    const plain = createGraphEngine<Attributes, Attributes>({ renderer, graph })
    plain.render()
    const gatewayWithout = frame!.nodes.find((node) => node.id === 'gateway')!
    expect(gatewayWithout.style.fill).not.toBe('#312c85')
    plain.destroy()

    const styled = createGraphEngine<Attributes, Attributes>({
      renderer,
      graph,
      styleRules: sigmaDisplayRules
    })
    styled.render()
    const gateway = frame!.nodes.find((node) => node.id === 'gateway')!
    expect(gateway.style.fill).toBe('#312c85')
    expect(gateway.radius).toBe(10)
    const critical = frame!.edges.find((edge) => edge.id === 'gateway-orders')!
    expect(critical.style).toMatchObject({ stroke: '#b91c1c', strokeWidth: 3 })
    const replication = frame!.edges.find(
      (edge) => edge.id === 'orders-db-replication'
    )!
    expect(replication.style.arrow?.end).toBe(false)
    styled.destroy()
  })
})
