import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LASSO_STATE,
  applyLassoSelection,
  cancelLasso,
  createSelectionState,
  endLasso,
  nodeIdsInLasso,
  startLasso,
  updateLasso
} from '@graphspotlight/interactions'
import { createViewport } from '@graphspotlight/renderer'

const viewport = createViewport({
  width: 200,
  height: 100,
  center: { x: 0, y: 0 },
  zoom: 1
})

describe('lasso interactions', () => {
  it('tracks an immutable rectangular lasso in screen and world space', () => {
    const started = startLasso({
      pointerId: 'primary',
      screenPoint: { x: 100, y: 50 },
      viewport
    })
    const updated = updateLasso(started.state, {
      pointerId: 'primary',
      screenPoint: { x: 140, y: 90 },
      viewport
    })

    expect(started).toMatchObject({
      previousState: DEFAULT_LASSO_STATE,
      changed: true,
      state: {
        active: true,
        mode: 'rectangle',
        pointerId: 'primary',
        startScreenPoint: { x: 100, y: 50 },
        currentScreenPoint: { x: 100, y: 50 },
        screenBounds: { minX: 100, minY: 50, maxX: 100, maxY: 50 },
        worldBounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }
      }
    })
    expect(updated).toMatchObject({
      changed: true,
      state: {
        currentScreenPoint: { x: 140, y: 90 },
        screenPoints: [
          { x: 100, y: 50 },
          { x: 140, y: 90 }
        ],
        worldPoints: [
          { x: 0, y: 0 },
          { x: 40, y: 40 }
        ],
        screenBounds: { minX: 100, minY: 50, maxX: 140, maxY: 90 },
        worldBounds: { minX: 0, minY: 0, maxX: 40, maxY: 40 }
      }
    })
    expect(Object.isFrozen(updated.state)).toBe(true)
    expect(Object.isFrozen(updated.state.screenPoints)).toBe(true)

    const ignored = updateLasso(updated.state, {
      pointerId: 'secondary',
      screenPoint: { x: 180, y: 90 },
      viewport
    })

    expect(ignored.changed).toBe(false)
    expect(ignored.state).toBe(updated.state)
  })

  it('ends and cancels only the matching active lasso pointer', () => {
    const lasso = startLasso({
      pointerId: 1,
      screenPoint: { x: 100, y: 50 },
      viewport
    }).state

    expect(endLasso(lasso, { pointerId: 2 }).changed).toBe(false)
    expect(endLasso(lasso, { pointerId: 1 })).toMatchObject({
      changed: true,
      state: {
        active: false,
        pointerId: null,
        screenPoints: [{ x: 100, y: 50 }]
      }
    })
    expect(cancelLasso(lasso, { pointerId: 1 })).toMatchObject({
      changed: true,
      state: DEFAULT_LASSO_STATE
    })
  })

  it('finds node IDs inside a rectangular lasso while ignoring null positions', () => {
    const lasso = updateLasso(
      startLasso({
        screenPoint: { x: 100, y: 50 },
        viewport
      }).state,
      {
        screenPoint: { x: 140, y: 90 },
        viewport
      }
    ).state

    expect(
      nodeIdsInLasso(lasso, [
        { id: 'inside', position: { x: 20, y: 20 } },
        { id: 'edge-overlap', position: { x: 44, y: 20 }, radius: 4 },
        { id: 'outside', position: { x: 60, y: 20 } },
        { id: 'unpositioned', position: null }
      ])
    ).toEqual(['inside', 'edge-overlap'])
  })

  it('finds node IDs inside a polygon lasso', () => {
    const started = startLasso({
      mode: 'polygon',
      screenPoint: { x: 100, y: 50 },
      viewport
    }).state
    const second = updateLasso(started, {
      screenPoint: { x: 140, y: 50 },
      viewport
    }).state
    const third = updateLasso(second, {
      screenPoint: { x: 120, y: 90 },
      viewport
    }).state

    expect(third).toMatchObject({
      active: true,
      mode: 'polygon',
      worldPoints: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 20, y: 40 }
      ]
    })
    expect(
      nodeIdsInLasso(third, [
        { id: 'inside', position: { x: 20, y: 15 } },
        { id: 'outside', position: { x: 35, y: 35 } }
      ])
    ).toEqual(['inside'])
  })

  it('preserves the polygon start point before threshold-based smoothing', () => {
    const started = startLasso({
      mode: 'polygon',
      screenPoint: { x: 100, y: 50 },
      viewport
    }).state
    const second = updateLasso(started, {
      screenPoint: { x: 101, y: 51 },
      viewport,
      appendThreshold: 10
    }).state
    const third = updateLasso(second, {
      screenPoint: { x: 102, y: 52 },
      viewport,
      appendThreshold: 10
    }).state

    expect(second.screenPoints).toEqual([
      { x: 100, y: 50 },
      { x: 101, y: 51 }
    ])
    expect(third.screenPoints).toEqual([
      { x: 100, y: 50 },
      { x: 102, y: 52 }
    ])
  })

  it('applies lasso results to node selection without replacing edge selection', () => {
    const selection = createSelectionState({
      selectedNodeIds: ['existing'],
      selectedEdgeIds: ['edge-a']
    })

    expect(applyLassoSelection(selection, ['a', 'a', 'b']).state).toEqual({
      selectedNodeIds: ['a', 'b'],
      selectedEdgeIds: ['edge-a']
    })
    expect(
      applyLassoSelection(selection, ['a', 'b'], { mode: 'add' }).state
    ).toEqual({
      selectedNodeIds: ['existing', 'a', 'b'],
      selectedEdgeIds: ['edge-a']
    })
    expect(
      applyLassoSelection(selection, ['existing', 'a'], {
        mode: 'toggle'
      }).state
    ).toEqual({
      selectedNodeIds: ['a'],
      selectedEdgeIds: ['edge-a']
    })
  })
})
