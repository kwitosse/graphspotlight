import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { createRenderSnapshot } from '../packages/engine/src/engine-render-snapshot.js'
import { RenderRecordCache } from '../packages/engine/src/render-record-cache.js'

function fixture() {
  const style = { radius: 12 }
  let last: RenderSnapshot | undefined
  const engine = createGraphEngine({
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        last = snapshot
      },
      pick: () => null
    },
    graph: {
      nodes: [
        {
          id: 'a',
          label: 'API',
          position: { x: 0, y: 0 },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: style }
        },
        { id: 'b', label: 'Worker', position: { x: 20, y: 0 } },
        { id: 'c', label: 'Queue', position: { x: 100, y: 0 } },
        { id: 'd', label: 'Store', position: { x: 130, y: 0 } }
      ],
      edges: [
        { id: 'ac1', source: 'a', target: 'c', label: 'First' },
        { id: 'ac2', source: 'a', target: 'c', label: 'Retry' },
        { id: 'bc', source: 'b', target: 'c' },
        { id: 'cd', source: 'c', target: 'd', label: 'Writes' }
      ]
    }
  })
  return {
    engine,
    style,
    frame() {
      engine.render()
      const reference = createRenderSnapshot({
        ...engine['state'],
        renderSnapshotCache: null,
        renderRecords: new RenderRecordCache()
      })
      expect(last).toEqual(reference)
      return last!
    }
  }
}

describe('render record reuse', () => {
  it('matches a cold snapshot through position, interaction, and style changes', () => {
    const { engine, style, frame } = fixture()
    try {
      const first = frame()
      engine.updateNodePosition('a', { x: 4, y: 5 })
      const moved = frame()
      expect(moved.nodes[0]).not.toBe(first.nodes[0])
      expect(moved.nodes[1]).toBe(first.nodes[1])
      expect(moved.edges[0]).not.toBe(first.edges[0])
      expect(moved.edges[3]).toBe(first.edges[3])
      expect(moved.edges[0].sourcePoint).toEqual({ x: 4, y: 5 })

      engine.setInteractionState({
        hoveredNodeId: 'a',
        selectedNodeIds: ['b'],
        highlightedEdgeIds: ['ac1']
      })
      frame()
      engine.setStyleRules({
        nodes: [
          {
            id: 'b',
            when: (node) => node.id === 'b',
            appearance: { node: { radius: 24 } }
          }
        ]
      })
      expect(frame().nodes[1].radius).toBe(24)
      engine.updateNodeMeasurements([{ id: 'd', width: 30, height: 12 }])
      expect(frame().nodes[3].boundary).toBe('rectangle')
      engine.clearNodeMeasurements(['d'])
      expect(frame().nodes[3].boundary).toBeUndefined()

      style.radius = 38
      engine.invalidateRender()
      expect(frame().nodes[0].radius).toBe(38)
      engine.setEdgeAnchors(({ source }) => ({
        source: { x: source.position.x + 1, y: source.position.y }
      }))
      expect(frame().edges[0].sourceAnchor).toEqual({ x: 5, y: 5 })
      engine.setEdgeAnchors(null)
      expect(frame().edges[0].sourceAnchor).toBeUndefined()
    } finally {
      engine.destroy()
    }
  })

  it('matches a cold snapshot as group and aggregate memberships change', () => {
    const { engine, frame } = fixture()
    try {
      const groups = [{ id: 'services', nodeIds: ['a', 'b'] }]
      expect(
        engine.setViewGroups({ groups, collapsedGroupIds: ['services'] }).ok
      ).toBe(true)
      const collapsed = frame()
      const relationship = collapsed.edges.find((edge) => edge.provenance)
      expect(relationship?.provenance?.sourceEdges).toHaveLength(3)
      engine.updateNodePosition('c', { x: 95, y: 4 })
      const moved = frame()
      expect(moved.edges.find((edge) => edge.provenance)?.provenance).toBe(
        relationship?.provenance
      )

      expect(engine.setViewGroups(undefined).ok).toBe(true)
      expect(
        engine.setViewEdgeAggregation({ id: 'calls', key: () => ['request'] })
          .ok
      ).toBe(true)
      const combined = frame()
      expect(
        combined.edges.find((edge) => edge.provenance)?.provenance?.sourceEdges
      ).toHaveLength(2)
      engine.store.removeEdge('ac2')
      expect(frame().edges.some((edge) => edge.provenance)).toBe(false)
    } finally {
      engine.destroy()
    }
  })

  it('matches a cold snapshot through changes of a large graph', () => {
    const count = 10_050
    const node = { [GRAPHORA_STYLE_ATTRIBUTE]: { radius: 7 } }
    const engineFrames: RenderSnapshot[] = []
    const engine = createGraphEngine({
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render: (snapshot) => engineFrames.push(snapshot),
        pick: () => null
      },
      graph: {
        nodes: Array.from({ length: count }, (_, index) => ({
          id: `n${index}`,
          position: { x: (index % 100) * 20, y: Math.floor(index / 100) * 20 },
          attributes: node
        })),
        edges: Array.from({ length: count }, (_, index) => ({
          id: `e${index}`,
          source: `n${index}`,
          target: `n${(index * 7 + 1) % count}`
        }))
      }
    })
    /** Compares without `toEqual`, which takes seconds for this many items. */
    const frame = () => {
      engine.render()
      const reference = createRenderSnapshot({
        ...engine['state'],
        renderSnapshotCache: null,
        renderRecords: new RenderRecordCache()
      })
      const last = engineFrames.at(-1)!
      for (const kind of ['nodes', 'edges'] as const) {
        expect(last[kind]).toHaveLength(reference[kind].length)
        const wrong = last[kind].findIndex(
          (item, place) =>
            JSON.stringify(item) !== JSON.stringify(reference[kind][place])
        )
        expect(last[kind][wrong]).toEqual(reference[kind][wrong])
      }
      return last
    }
    try {
      const first = frame()
      expect(first.nodes[0].style).toBe(first.nodes[1].style)
      engine.updateNodePosition('n5', { x: 1, y: 2 })
      const moved = frame()
      expect(moved.nodes[5].position).toEqual({ x: 1, y: 2 })
      expect(moved.edges[900]).toBe(first.edges[900])
      engine.setInteractionState({
        hoveredNodeId: 'n5',
        selectedNodeIds: ['n9000']
      })
      frame()
      engine.updateNodeMeasurements([{ id: 'n7', width: 30, height: 12 }])
      expect(frame().nodes[7].boundary).toBe('rectangle')
      engine.clearNodeMeasurements(['n7'])
      frame()
      engine.store.removeNode('n3')
      engine.setInteractionState({})
      expect(frame().nodes).toHaveLength(count - 1)
      engine.setViewGroups({
        groups: [{ id: 'g', nodeIds: ['n10', 'n11', 'n12'] }],
        collapsedGroupIds: ['g']
      })
      expect(frame().nodes).toHaveLength(count - 3)
      engine.setViewGroups(undefined)
      frame()
      engine.store.loadGraph({
        nodes: [
          { id: 'n1', position: { x: 0, y: 0 } },
          { id: 'n2', position: { x: 9, y: 0 } }
        ],
        edges: [{ id: 'e1', source: 'n2', target: 'n1' }]
      })
      expect(frame().edges[0].sourcePoint).toEqual({ x: 9, y: 0 })
    } finally {
      engine.destroy()
    }
  })
})
