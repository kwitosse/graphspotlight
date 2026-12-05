import { describe, expect, it } from 'vitest'

import {
  clickEventFromPick,
  contextMenuEventFromPick,
  tooltipEventFromPick,
  focusViewportOnNode,
  focusViewportOnNodes,
  isClickWithinDragThreshold
} from '@graphspotlight/interactions'
import type { EdgePickResult, NodePickResult } from '@graphspotlight/renderer'
import { createViewport } from '@graphspotlight/renderer'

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

  it('passes a renderer anchor through node menu and tooltip intents', () => {
    const viewport = createViewport({ width: 300, height: 200 })
    const picked = {
      type: 'node',
      nodeId: 'a',
      node: { id: 'a' },
      screenPoint: { x: 145, y: 105 },
      worldPoint: { x: -5, y: 5 }
    } as NodePickResult
    const anchor = {
      type: 'node' as const,
      bounds: { left: 130, top: 80, right: 170, bottom: 120 }
    }
    const menu = contextMenuEventFromPick(picked, viewport, { anchor })
    const tooltip = tooltipEventFromPick(picked, viewport, { anchor })
    expect(menu?.anchor).toEqual(anchor)
    expect(tooltip?.anchor).toEqual(anchor)
    expect(menu?.screenPoint).toBe(picked.screenPoint)
    expect(tooltipEventFromPick(picked, viewport)).not.toHaveProperty('anchor')
    const canvas = { ...picked, type: 'canvas' as const }
    expect(
      contextMenuEventFromPick(canvas, viewport, { anchor })
    ).not.toHaveProperty('anchor')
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

  it('creates context-menu payloads from pick results without owning menu UI', () => {
    const viewport = createViewport({ width: 300, height: 200 })
    const nodePick = {
      type: 'node',
      nodeId: 'a',
      node: { id: 'a' },
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 }
    } as NodePickResult
    const edgePick = {
      type: 'edge',
      edgeId: 'ab',
      edge: { id: 'ab' },
      screenPoint: { x: 160, y: 110 },
      worldPoint: { x: 10, y: 10 }
    } as EdgePickResult

    expect(contextMenuEventFromPick(nodePick, viewport)).toMatchObject({
      type: 'node:context-menu',
      nodeId: 'a',
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 },
      viewport,
      trigger: 'pointer'
    })
    expect(
      contextMenuEventFromPick(edgePick, viewport, { trigger: 'keyboard' })
    ).toMatchObject({
      type: 'edge:context-menu',
      edgeId: 'ab',
      trigger: 'keyboard'
    })
    expect(
      contextMenuEventFromPick(
        {
          type: 'canvas',
          screenPoint: { x: 1, y: 2 },
          worldPoint: { x: -10, y: -20 }
        },
        viewport,
        { trigger: 'programmatic' }
      )
    ).toMatchObject({
      type: 'canvas:context-menu',
      trigger: 'programmatic'
    })
    expect(contextMenuEventFromPick({ type: 'miss' } as never, viewport)).toBe(
      null
    )
    expect(contextMenuEventFromPick(null, viewport)).toBeNull()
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
