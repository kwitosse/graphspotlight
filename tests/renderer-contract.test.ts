import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  screenToWorld,
  type GraphRenderer,
  type PickResult,
  type RenderSnapshot,
  type ViewportSize
} from '@graphspotlight/renderer'

function testContainer(): HTMLElement {
  return { nodeType: 1 } as HTMLElement
}

function createSnapshot(): RenderSnapshot<
  { kind: string },
  { weight: number }
> {
  const viewport = createViewport({
    width: 640,
    height: 480,
    center: { x: 10, y: 20 },
    zoom: 2
  })
  const node = {
    id: 'a',
    key: 'a',
    position: { x: 10, y: 20 },
    radius: DEFAULT_RENDER_THEME.node.radius,
    size: { width: 32, height: 32 },
    label: 'Alpha',
    data: { kind: 'person' },
    attributes: {},
    needsLayout: false,
    style: DEFAULT_RENDER_THEME.node
  }
  const edge = {
    id: 'ab',
    key: 'ab',
    sourceId: 'a',
    targetId: 'b',
    sourceKey: 'a',
    targetKey: 'b',
    sourcePoint: { x: 10, y: 20 },
    targetPoint: { x: 40, y: 20 },
    label: 'connects',
    data: { weight: 2 },
    attributes: {},
    directed: true,
    style: DEFAULT_RENDER_THEME.edge
  }

  return {
    viewport,
    nodes: [node],
    edges: [edge],
    labels: [
      {
        id: 'node:a:label',
        ownerType: 'node',
        ownerId: 'a',
        ownerKey: 'a',
        text: 'Alpha',
        position: node.position,
        style: DEFAULT_RENDER_THEME.label
      }
    ],
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    version: 7
  }
}

describe('renderer contract', () => {
  it('supports a mock renderer lifecycle, resize, render, pick, and destroy', () => {
    const calls: string[] = []
    const pickResults: Array<PickResult<
      { kind: string },
      { weight: number }
    > | null> = []
    const snapshot = createSnapshot()
    const renderer: GraphRenderer<{ kind: string }, { weight: number }> = {
      mount: vi.fn(() => calls.push('mount')),
      unmount: vi.fn(() => calls.push('unmount')),
      destroy: vi.fn(() => calls.push('destroy')),
      resize: vi.fn((size: ViewportSize) => {
        calls.push(`resize:${size.width}x${size.height}`)
      }),
      render: vi.fn((nextSnapshot) => {
        calls.push(`render:${nextSnapshot.version}`)
      }),
      pick: vi.fn((point, nextSnapshot = snapshot) => {
        const worldPoint = screenToWorld(nextSnapshot.viewport, point)

        if (point.x === 1) {
          return null
        }

        if (point.x === 2) {
          return {
            type: 'edge',
            edgeId: nextSnapshot.edges[0].id,
            edge: nextSnapshot.edges[0],
            screenPoint: point,
            worldPoint,
            distance: 3
          }
        }

        if (point.x === 3) {
          return {
            type: 'canvas',
            screenPoint: point,
            worldPoint
          }
        }

        if (point.x === 4) {
          return {
            type: 'miss',
            screenPoint: point,
            worldPoint
          }
        }

        return {
          type: 'node',
          nodeId: nextSnapshot.nodes[0].id,
          node: nextSnapshot.nodes[0],
          screenPoint: point,
          worldPoint,
          distance: 0
        }
      })
    }

    renderer.mount(testContainer())
    renderer.resize({ width: 640, height: 480 })
    renderer.render(snapshot)
    pickResults.push(renderer.pick({ x: 320, y: 240 }, snapshot))
    pickResults.push(renderer.pick({ x: 2, y: 240 }, snapshot))
    pickResults.push(renderer.pick({ x: 3, y: 240 }, snapshot))
    pickResults.push(renderer.pick({ x: 4, y: 240 }, snapshot))
    pickResults.push(renderer.pick({ x: 1, y: 240 }, snapshot))
    renderer.unmount()
    renderer.destroy?.()

    expect(calls).toEqual([
      'mount',
      'resize:640x480',
      'render:7',
      'unmount',
      'destroy'
    ])
    expect(pickResults.map((result) => result?.type ?? null)).toEqual([
      'node',
      'edge',
      'canvas',
      'miss',
      null
    ])
    expect(pickResults[0]).toMatchObject({
      type: 'node',
      nodeId: 'a',
      worldPoint: { x: 10, y: 20 }
    })
  })

  it('keeps render snapshots renderer-ready instead of raw graph input', () => {
    const snapshot = createSnapshot()

    expect(snapshot).toMatchObject({
      viewport: { width: 640, height: 480 },
      nodes: [
        { id: 'a', position: { x: 10, y: 20 }, style: { visible: true } }
      ],
      edges: [
        {
          id: 'ab',
          sourcePoint: { x: 10, y: 20 },
          targetPoint: { x: 40, y: 20 }
        }
      ],
      labels: [{ ownerType: 'node', text: 'Alpha' }],
      theme: { backgroundColor: '#ffffff' },
      interaction: { selectedNodeIds: [], selectedEdgeIds: [] },
      version: 7
    })
  })

  it('does not import React or accept RawGraph in the renderer contract', () => {
    const source = readFileSync(
      new URL('../packages/renderer/src/contract.ts', import.meta.url),
      'utf8'
    )

    expect(source).not.toMatch(/from ['"]react['"]/i)
    expect(source).not.toContain('RawGraph')
  })
})
