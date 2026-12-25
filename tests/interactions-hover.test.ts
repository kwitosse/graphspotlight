import { describe, expect, it } from 'vitest'

import type { EdgePickResult, NodePickResult } from '@graphspotlight/renderer'
import {
  DEFAULT_HOVER_STATE,
  clearHover,
  createHoverState,
  hoverTargetFromPick,
  updateHoverFromPick
} from '@graphspotlight/interactions'
import { updateHover } from '@graphspotlight/interactions/internal'

describe('hover interactions', () => {
  it('creates immutable empty, node, and edge hover states', () => {
    expect(createHoverState()).toBe(DEFAULT_HOVER_STATE)
    expect(Object.isFrozen(DEFAULT_HOVER_STATE)).toBe(true)
    expect(createHoverState({ type: 'node', nodeId: 'a' })).toEqual({
      hoveredNodeId: 'a',
      hoveredEdgeId: null
    })
    expect(createHoverState({ type: 'edge', edgeId: 'ab' })).toEqual({
      hoveredNodeId: null,
      hoveredEdgeId: 'ab'
    })
  })

  it('maps renderer pick results to hover targets', () => {
    const nodePick = {
      type: 'node',
      nodeId: 'a'
    } as NodePickResult
    const edgePick = {
      type: 'edge',
      edgeId: 'ab'
    } as EdgePickResult

    expect(hoverTargetFromPick(nodePick)).toEqual({
      type: 'node',
      nodeId: 'a'
    })
    expect(hoverTargetFromPick(edgePick)).toEqual({
      type: 'edge',
      edgeId: 'ab'
    })
    expect(hoverTargetFromPick({ type: 'canvas' } as never)).toBeNull()
    expect(hoverTargetFromPick({ type: 'miss' } as never)).toBeNull()
    expect(hoverTargetFromPick(null)).toBeNull()
  })

  it('updates hover state idempotently and reports changed transitions', () => {
    const initial = createHoverState()
    const nodeUpdate = updateHover(initial, { type: 'node', nodeId: 'a' })

    expect(nodeUpdate).toMatchObject({
      previousState: initial,
      state: { hoveredNodeId: 'a', hoveredEdgeId: null },
      changed: true
    })

    const repeatUpdate = updateHover(nodeUpdate.state, {
      type: 'node',
      nodeId: 'a'
    })

    expect(repeatUpdate.changed).toBe(false)
    expect(repeatUpdate.state).toBe(nodeUpdate.state)

    const edgeUpdate = updateHoverFromPick(nodeUpdate.state, {
      type: 'edge',
      edgeId: 'ab'
    } as EdgePickResult)

    expect(edgeUpdate).toMatchObject({
      state: { hoveredNodeId: null, hoveredEdgeId: 'ab' },
      changed: true
    })
  })

  it('clears hover without carrying selection, focus, or drag state', () => {
    const state = createHoverState({ type: 'node', nodeId: 'a' })
    const cleared = clearHover(state)

    expect(cleared).toMatchObject({
      previousState: state,
      state: DEFAULT_HOVER_STATE,
      changed: true
    })
    expect(Object.keys(cleared.state)).toEqual([
      'hoveredNodeId',
      'hoveredEdgeId'
    ])
    expect(clearHover(DEFAULT_HOVER_STATE).changed).toBe(false)
  })
})
