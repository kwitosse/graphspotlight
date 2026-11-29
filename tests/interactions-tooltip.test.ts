import { describe, expect, it } from 'vitest'

import { tooltipEventFromPick } from '@graphspotlight/interactions'
import type { EdgePickResult, NodePickResult } from '@graphspotlight/renderer'
import { createViewport } from '@graphspotlight/renderer'

describe('tooltip interactions', () => {
  it('creates node, edge, and canvas tooltip payloads from pick results', () => {
    const viewport = createViewport({ width: 300, height: 200 })
    const nodePick = {
      type: 'node',
      nodeId: 'a',
      node: { id: 'a', label: 'Alpha' },
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 }
    } as NodePickResult
    const edgePick = {
      type: 'edge',
      edgeId: 'ab',
      edge: { id: 'ab', source: 'a', target: 'b' },
      screenPoint: { x: 160, y: 110 },
      worldPoint: { x: 10, y: 10 }
    } as EdgePickResult

    expect(tooltipEventFromPick(nodePick, viewport)).toMatchObject({
      type: 'node:tooltip',
      nodeId: 'a',
      screenPoint: { x: 150, y: 100 },
      worldPoint: { x: 0, y: 0 },
      viewport,
      trigger: 'hover',
      showDelayMs: 0,
      hideDelayMs: 0
    })
    expect(
      tooltipEventFromPick(edgePick, viewport, {
        trigger: 'focus',
        showDelayMs: 160,
        hideDelayMs: 90
      })
    ).toMatchObject({
      type: 'edge:tooltip',
      edgeId: 'ab',
      trigger: 'focus',
      showDelayMs: 160,
      hideDelayMs: 90
    })
    expect(
      tooltipEventFromPick(
        {
          type: 'canvas',
          screenPoint: { x: 1, y: 2 },
          worldPoint: { x: -10, y: -20 }
        },
        viewport,
        { trigger: 'programmatic' }
      )
    ).toMatchObject({
      type: 'canvas:tooltip',
      trigger: 'programmatic'
    })
    expect(tooltipEventFromPick({ type: 'miss' } as never, viewport)).toBe(null)
    expect(tooltipEventFromPick(null, viewport)).toBeNull()
  })

  it('validates tooltip delay options', () => {
    const viewport = createViewport({ width: 300, height: 200 })
    const pick = {
      type: 'canvas',
      screenPoint: { x: 1, y: 2 },
      worldPoint: { x: -10, y: -20 }
    } as const

    expect(() =>
      tooltipEventFromPick(pick, viewport, { showDelayMs: Number.NaN })
    ).toThrow('Tooltip show delay must be a finite number.')
    expect(() =>
      tooltipEventFromPick(pick, viewport, { hideDelayMs: -1 })
    ).toThrow('Tooltip hide delay must be greater than or equal to 0.')
  })
})
