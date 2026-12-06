import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  getSourceNodeSize,
  type GraphId
} from '@graphspotlight/core'
import {
  createSelectionResizeHistory,
  captureResizeSelection,
  proposeSelectionResize,
  resizeFixture
} from '../apps/storybook/src/recipes/selection-resize'

function fixture() {
  const store = createGraphStore({
    nodes: [
      ...resizeFixture.map(({ id, label, position, size, port }) => ({
        id,
        label,
        position,
        attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size, ports: [port] }
      })),
      { id: 'other', position: { x: 110, y: -50 } }
    ],
    edges: [
      {
        id: 'link',
        source: 'source',
        target: 'relay',
        attributes: { sourcePort: 'out', targetPort: 'in' }
      }
    ]
  })
  const history = createSelectionResizeHistory(store)
  const ids = resizeFixture.map(({ id }) => id)
  const limits = new Map<
    GraphId,
    {
      min: { width: number; height: number }
      max: { width: number; height: number }
    }
  >(resizeFixture.map(({ id, min, max }) => [id, { min, max }]))
  const capture = () => captureResizeSelection(store.snapshot(), ids, limits)!
  return { store, history, ids, limits, capture }
}

describe('selection frame resize recipe', () => {
  it('clamps to the intersection of each member’s positive size limits and fixes the opposite corner', () => {
    const { store, history, capture } = fixture()
    const initial = store.snapshot()
    const selection = capture()
    expect(selection.anchor).toEqual({ x: -120, y: -54 })
    expect(selection.corner).toEqual({ x: 53, y: 53 })
    expect([selection.lower, selection.upper]).toEqual([0.8, 1.4])
    const smaller = proposeSelectionResize(selection, -2)!
    expect(smaller.scale).toBe(0.8)
    expect(smaller.bodies[1].height).toBe(40)
    const larger = proposeSelectionResize(selection, 4)!
    expect(larger.scale).toBe(1.4)
    expect(larger.bodies[0].height).toBe(56)
    for (const proposal of [smaller, larger]) {
      const [left, right] = proposal.bodies
      expect(left.position.x - left.width / 2).toBeCloseTo(-120)
      expect(left.position.y - left.height / 2).toBeCloseTo(-54)
      expect((right.position.x - left.position.x) / (30 - -88)).toBeCloseTo(
        proposal.scale
      )
      expect(right.width / right.height).toBeCloseTo(46 / 50)
    }
    expect(proposeSelectionResize(selection, NaN)).toBeNull()
    expect(proposeSelectionResize(selection, Infinity)).toBeNull()
    expect(store.snapshot()).toEqual(initial)
    expect(history.getState().undoCount).toBe(0)
    history.dispose()
  })

  it('publishes position and dimensions once, preserves links and undoes without touching a newer unrelated edit', () => {
    const { store, history, capture } = fixture()
    const initial = store.snapshot()
    const edges = store.getEdges()
    const versions: number[] = []
    const off = store.on('graph:batch-applied', () =>
      versions.push(store.getVersion())
    )
    expect(history.apply(proposeSelectionResize(capture(), 1.4)!)).toBe(
      'applied'
    )
    expect(versions).toEqual([initial.version + 1])
    expect(store.getEdges()).toEqual(edges)
    const source = store.getNode('source')!
    expect(getSourceNodeSize(source.attributes)).toEqual({
      width: 89.6,
      height: 56
    })
    expect(source.attributes.ports).toEqual(initial.nodes[0].attributes.ports)
    expect(history.getState().undoCount).toBe(1)
    store.updateNodePosition('other', { x: 114, y: -25 })
    expect(history.undo()).toBe('applied')
    expect(store.getNodes().slice(0, 2)).toEqual(initial.nodes.slice(0, 2))
    expect(store.getNode('other')?.position).toEqual({ x: 114, y: -25 })
    expect(history.redo()).toBe('applied')
    expect(store.getNode('source')).toEqual(source)
    expect(store.getEdges()).toEqual(edges)
    off()
    history.dispose()
  })

  it('rejects ineligible, stale or foreign selections and leaves no entry for a no-op', () => {
    const { store, history, capture, limits } = fixture()
    expect(
      captureResizeSelection(store.snapshot(), ['source', 'other'], limits)
    ).toBeNull()
    expect(
      captureResizeSelection(store.snapshot(), ['source', 'source'], limits)
    ).toBeNull()
    expect(
      captureResizeSelection(store.snapshot(), ['source', 'missing'], limits)
    ).toBeNull()
    expect(history.apply(proposeSelectionResize(capture(), 1)!)).toBe(
      'unchanged'
    )
    const proposal = proposeSelectionResize(capture(), 1.1)!
    const other = fixture()
    expect(other.history.apply(proposal)).toBe('stale')
    other.history.dispose()
    store.updateNodePosition('other', { x: 111, y: -50 })
    expect(history.apply(proposal)).toBe('stale')
    expect(history.getState().undoCount).toBe(0)
    expect(store.getNode('source')?.position).toEqual({ x: -88, y: -34 })
    history.dispose()
  })

  it('preserves a synchronous batch observer edit to an unselected node through undo and redo', () => {
    const { store, history, capture } = fixture()
    const hostPosition = { x: 811, y: -321 }
    const stop = store.on('graph:batch-applied', () => {
      stop()
      store.updateNodePosition('other', hostPosition)
      store.applyBatch([
        { type: 'update-node-label', id: 'source', label: 'Host label' },
        {
          type: 'update-node-attributes',
          id: 'source',
          attributes: { ports: [{ id: 'out', side: 'right', offset: 0.8 }] }
        }
      ])
      expect(history.undo()).toBe('busy')
    })
    expect(history.apply(proposeSelectionResize(capture(), 1.27)!)).toBe(
      'applied'
    )
    expect(history.getState().undoCount).toBe(1)
    expect(store.getNode('other')?.position).toEqual(hostPosition)
    expect(history.undo()).toBe('applied')
    expect(store.getNode('other')?.position).toEqual(hostPosition)
    expect(store.getNode('source')?.label).toBe('Host label')
    expect(store.getNode('source')?.attributes.ports).toEqual([
      { id: 'out', side: 'right', offset: 0.8 }
    ])
    expect(history.redo()).toBe('applied')
    expect(store.getNode('source')?.label).toBe('Host label')
    expect(store.getNode('source')?.attributes.ports).toEqual([
      { id: 'out', side: 'right', offset: 0.8 }
    ])
    expect(store.getNode('other')?.position).toEqual(hostPosition)
    history.dispose()
  })

  it('notifies the synchronous history observer after the resize and preserves its conflicting geometry', () => {
    const { store, history, capture } = fixture()
    const prepared = proposeSelectionResize(capture(), 1.27)!
    const beforeVersion = store.getVersion()
    const hostPosition = { x: 811, y: -321 }
    const observedVersions: number[] = []
    history.onChange(() => {
      if (observedVersions.length) return
      observedVersions.push(store.getVersion())
      store.updateNodePosition('source', hostPosition)
      store.updateNodePosition('other', hostPosition)
    })
    const result = history.apply(prepared)
    expect(observedVersions).toEqual([beforeVersion + 1])
    expect(result).toBe('committed-conflict')
    expect(store.getNode('source')?.position).toEqual(hostPosition)
    expect(history.undo()).toBe('conflict')
    expect(store.getNode('other')?.position).toEqual(hostPosition)
    history.dispose()
  })

  it('refuses undo and redo atomically when the host has changed an owned field', () => {
    const { store, history, capture } = fixture()
    const proposal = proposeSelectionResize(capture(), 1.2)!
    expect(history.apply(proposal)).toBe('applied')
    store.updateNodePosition('source', { x: 50, y: 60 })
    let edited = store.snapshot()
    expect(history.undo()).toBe('conflict')
    expect(store.snapshot()).toEqual(edited)
    expect(history.getState()).toEqual({ undoCount: 1, redoCount: 0 })

    store.updateNodePosition('source', proposal.bodies[0].position)
    expect(history.undo()).toBe('applied')
    store.updateNodeAttributes('relay', {
      [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 46, height: 54 }
    })
    edited = store.snapshot()
    expect(history.redo()).toBe('conflict')
    expect(store.snapshot()).toEqual(edited)
    expect(history.getState()).toEqual({ undoCount: 0, redoCount: 1 })
    history.dispose()
  })

  it('reports a committed batch when a synchronous store observer throws', () => {
    const { store, history, capture } = fixture()
    const before = store.snapshot()
    const stop = store.on('graph:batch-applied', () => {
      stop()
      throw new Error('Host observer error')
    })
    expect(history.apply(proposeSelectionResize(capture(), 1.2)!)).toBe(
      'observer-error'
    )
    expect(store.getVersion()).toBe(before.version + 1)
    expect(history.getState().undoCount).toBe(1)
    expect(history.undo()).toBe('applied')
    expect(store.getNodes()).toEqual(before.nodes)
    history.dispose()
  })
})
