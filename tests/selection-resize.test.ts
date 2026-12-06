import { describe, expect, it } from 'vitest'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  getSourceNodeSize,
  type GraphId
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  applySelectionResize,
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
  const history = createEditHistory(store)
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
    expect(
      applySelectionResize(
        store,
        history,
        proposeSelectionResize(capture(), 1.4)!
      )
    ).toBe('applied')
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
    expect(history.undo().ok).toBe(true)
    expect(store.getNodes().slice(0, 2)).toEqual(initial.nodes.slice(0, 2))
    expect(store.getNode('other')?.position).toEqual({ x: 114, y: -25 })
    expect(history.redo().ok).toBe(true)
    expect(store.getNode('source')).toEqual(source)
    expect(store.getEdges()).toEqual(edges)
    off()
    history.dispose()
  })

  it('rejects ineligible, stale or foreign selections and leaves no entry for a no-op or busy history', () => {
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
    expect(
      applySelectionResize(
        store,
        history,
        proposeSelectionResize(capture(), 1)!
      )
    ).toBe('unchanged')
    const proposal = proposeSelectionResize(capture(), 1.1)!
    const busy = history.begin('Editing another item')
    expect(applySelectionResize(store, history, proposal)).toBe('busy')
    expect(busy.end()).toBeNull()
    const other = fixture()
    expect(applySelectionResize(other.store, other.history, proposal)).toBe(
      'stale'
    )
    other.history.dispose()
    store.updateNodePosition('other', { x: 111, y: -50 })
    expect(applySelectionResize(store, history, proposal)).toBe('stale')
    expect(history.getState().undoCount).toBe(0)
    expect(store.getNode('source')?.position).toEqual({ x: -88, y: -34 })
    history.dispose()
  })
})
