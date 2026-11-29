import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PAN_STATE,
  cancelPan,
  endPan,
  fitViewportToBounds,
  fitViewportToNode,
  startPan,
  updatePan,
  zoomViewportByWheel
} from '@graphspotlight/interactions'
import { createViewport, screenToWorld } from '@graphspotlight/renderer'

describe('pan and zoom interactions', () => {
  it('starts and updates pan state through pointer-matched screen deltas', () => {
    const viewport = createViewport({
      width: 300,
      height: 200,
      center: { x: 0, y: 0 },
      zoom: 2
    })
    const started = startPan({
      pointerId: 1,
      screenPoint: { x: 100, y: 100 },
      viewport
    })
    const updated = updatePan(started.state, {
      pointerId: 1,
      screenPoint: { x: 120, y: 90 }
    })

    expect(started).toMatchObject({
      previousState: DEFAULT_PAN_STATE,
      changed: true,
      viewport
    })
    expect(updated).toMatchObject({
      changed: true,
      viewport: { center: { x: -10, y: 5 }, zoom: 2 },
      state: {
        pointerId: 1,
        delta: { x: 20, y: -10 },
        currentScreenPoint: { x: 120, y: 90 }
      }
    })
    expect(Object.isFrozen(updated.state)).toBe(true)

    const ignored = updatePan(updated.state, {
      pointerId: 2,
      screenPoint: { x: 500, y: 500 }
    })

    expect(ignored.changed).toBe(false)
    expect(ignored.state).toBe(updated.state)
  })

  it('ends and cancels pan only for the matching pointer', () => {
    const pan = startPan({
      pointerId: 'primary',
      screenPoint: { x: 0, y: 0 },
      viewport: createViewport()
    }).state

    expect(endPan(pan, { pointerId: 'secondary' }).changed).toBe(false)
    expect(endPan(pan, { pointerId: 'primary' })).toMatchObject({
      state: DEFAULT_PAN_STATE,
      changed: true
    })
    expect(cancelPan(pan, { pointerId: 'primary' })).toMatchObject({
      state: DEFAULT_PAN_STATE,
      changed: true
    })
  })

  it('zooms around the cursor and clamps to viewport zoom limits', () => {
    const viewport = createViewport({
      width: 300,
      height: 200,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.5,
      maxZoom: 3
    })
    const cursor = { x: 200, y: 100 }
    const worldBefore = screenToWorld(viewport, cursor)
    const zoomed = zoomViewportByWheel(viewport, {
      screenPoint: cursor,
      deltaY: -100,
      sensitivity: 0.01
    })

    expect(zoomed.changed).toBe(true)
    expect(zoomed.viewport.zoom).toBeCloseTo(2.718281828)
    expect(screenToWorld(zoomed.viewport, cursor)).toEqual(worldBefore)

    expect(
      zoomViewportByWheel(viewport, {
        screenPoint: cursor,
        deltaY: -1000,
        sensitivity: 0.01
      }).viewport.zoom
    ).toBe(3)
  })

  it('fits bounds and nodes through renderer viewport helpers', () => {
    const viewport = createViewport({
      width: 400,
      height: 200,
      zoom: 1,
      maxZoom: 10
    })
    const fittedBounds = fitViewportToBounds(
      viewport,
      {
        minX: -50,
        minY: -25,
        maxX: 50,
        maxY: 25,
        width: 100,
        height: 50
      },
      { padding: 50 }
    )
    const fittedNode = fitViewportToNode(
      viewport,
      { position: { x: 20, y: -10 }, radius: 10 },
      { padding: 20 }
    )

    expect(fittedBounds).toMatchObject({
      changed: true,
      viewport: { center: { x: 0, y: 0 }, zoom: 2 }
    })
    expect(fittedNode.viewport.center).toEqual({ x: 20, y: -10 })
    expect(fittedNode.viewport.zoom).toBe(8)
    expect(fitViewportToBounds(viewport, null).changed).toBe(false)
  })
})
