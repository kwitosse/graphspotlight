import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine, showOtherEnd } from '@graphspotlight/engine'

const createMap = () =>
  createGraphEngine({
    graph: {
      nodes: [
        { id: 'harbour', position: { x: 0, y: 0 } },
        { id: 'market', position: { x: 60, y: 0 } },
        { id: 'airport', position: { x: 2000, y: 0 } },
        { id: 'depot' }
      ],
      edges: [
        { id: 'short', source: 'harbour', target: 'market' },
        { id: 'long', source: 'airport', target: 'harbour' },
        { id: 'unplaced', source: 'harbour', target: 'depot' }
      ]
    },
    viewport: {
      width: 400,
      height: 300,
      center: { x: 0, y: 0 },
      zoom: 1.5,
      minZoom: 0.1,
      maxZoom: 4
    }
  })
const settled = () => new Promise((resolve) => setTimeout(resolve, 600))

describe('jump to the other end of an edge', () => {
  it('goes to the end that is out of view and selects it', async () => {
    const engine = createMap()
    const onViewportChange = vi.fn()
    // Closer to the end out of view, which still wins.
    const from = { x: 1900, y: 0 }
    const node = showOtherEnd(engine, 'long', { from, onViewportChange })
    expect(node?.id).toBe('airport')
    expect(engine.getInteractionState().selectedNodeIds).toEqual(['airport'])
    await settled()
    expect(engine.getViewport().center).toEqual({ x: 2000, y: 0 })
    expect(engine.getViewport().zoom).toBe(1.5)
    expect(onViewportChange).toHaveBeenCalledOnce()
    // The same edge leads back.
    expect(showOtherEnd(engine, 'long')?.id).toBe('harbour')
    engine.destroy()
  })

  it('takes the end further from the click when both are in view', () => {
    const engine = createMap()
    expect(showOtherEnd(engine, 'short', { from: { x: 5, y: 0 } })?.id).toBe(
      'market'
    )
    expect(showOtherEnd(engine, 'short', { from: { x: 55, y: 0 } })?.id).toBe(
      'harbour'
    )
    engine.destroy()
  })

  it('leaves the selection to the app or alone', () => {
    const engine = createMap()
    const onSelectionChange = vi.fn()
    showOtherEnd(engine, 'long', { onSelectionChange })
    expect(onSelectionChange).toHaveBeenCalledWith({
      selectedNodeIds: ['airport'],
      selectedEdgeIds: []
    })
    showOtherEnd(engine, 'long', { select: false })
    expect(engine.getInteractionState().selectedNodeIds).toEqual([])
    engine.destroy()
  })

  it('does nothing without the edge or a place for its end', () => {
    const engine = createMap()
    const before = engine.getViewport()
    expect(showOtherEnd(engine, 'missing')).toBeNull()
    expect(showOtherEnd(engine, 'unplaced')).toBeNull()
    expect(engine.getViewport()).toEqual(before)
    engine.destroy()
  })
})
