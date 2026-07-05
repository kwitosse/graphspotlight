import { describe, expect, it } from 'vitest'

import {
  clickEventFromPick,
  focusViewportOnNode,
  focusViewportOnNodes,
  isClickWithinDragThreshold
} from '@graphora/interactions'
import type { NodePickResult } from '@graphora/renderer'
import { createViewport } from '@graphora/renderer'

describe('click events and focus helpers', () => {
  it('creates node and canvas click payloads from pick results', () => {
    const viewport = createViewport({ width: 300, height: 200 })
    const nodePick = {
      type: 'node',
      nodeId: 'a',
      node: { id: 'a' },
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 }
    } as NodePickResult

    expect(clickEventFromPick(nodePick, viewport)).toMatchObject({
      type: 'node:clicked',
      nodeId: 'a',
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 },
      viewport
    })
    expect(
      clickEventFromPick(
        {
          type: 'canvas',
          screenPoint: { x: 1, y: 2 },
          worldPoint: { x: -10, y: -20 }
        },
        viewport
      )
    ).toMatchObject({
      type: 'canvas:clicked',
      screenPoint: { x: 1, y: 2 },
      worldPoint: { x: -10, y: -20 },
      viewport
    })
    expect(clickEventFromPick({ type: 'miss' } as never, viewport)).toBeNull()
    expect(clickEventFromPick(null, viewport)).toBeNull()
  })

  it('detects whether pointer movement should still count as a click', () => {
    expect(isClickWithinDragThreshold({ x: 0, y: 0 }, { x: 3, y: 4 }, 5)).toBe(
      true
    )
    expect(isClickWithinDragThreshold({ x: 0, y: 0 }, { x: 3, y: 4 }, 4)).toBe(
      false
    )
    expect(() =>
      isClickWithinDragThreshold({ x: 0, y: 0 }, { x: 1, y: 1 }, -1)
    ).toThrow('Click drag threshold must be greater than or equal to 0.')
  })

  it('focuses one node or a set of nodes through viewport fit helpers', () => {
    const viewport = createViewport({
      width: 400,
      height: 200,
      maxZoom: 10
    })
    const focusedNode = focusViewportOnNode(
      viewport,
      {
        position: { x: 30, y: -20 },
        radius: 10
      },
      { padding: 20 }
    )
    const focusedNodes = focusViewportOnNodes(
      viewport,
      [
        { position: { x: -50, y: 0 }, radius: 10 },
        { position: { x: 50, y: 0 }, radius: 10 }
      ],
      { padding: 40 }
    )

    expect(focusedNode.viewport.center).toEqual({ x: 30, y: -20 })
    expect(focusedNode.changed).toBe(true)
    expect(focusedNodes.viewport.center).toEqual({ x: 0, y: 0 })
    expect(focusedNodes.viewport.zoom).toBeCloseTo(2.6666666667)
    expect(focusViewportOnNodes(viewport, []).changed).toBe(false)
  })
})
