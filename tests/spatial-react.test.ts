import * as React from 'react'
import { describe, expect, it } from 'vitest'
import { act, create } from 'react-test-renderer'
import { createGraphStore } from '@graphspotlight/core'
import {
  attributeCoordinates,
  type SpatialRenderer
} from '@graphspotlight/spatial'
import { SpatialGraphView } from '@graphspotlight/spatial/react'
import { fakeDom } from './helpers/spatial-dom.js'

const binding = {
  kind: 'xyz' as const,
  units: 'm',
  coordinates: attributeCoordinates('x', 'y', 'z')
}

function graph() {
  return createGraphStore({
    nodes: [
      {
        id: 'a',
        label: 'A',
        position: { x: 0, y: 0 },
        attributes: { x: 0, y: 0, z: 0, tier: 'one' }
      },
      {
        id: 'b',
        label: 'B',
        position: { x: 5, y: 5 },
        attributes: { x: 10, y: 0, z: 4, tier: 'two' }
      }
    ]
  })
}

describe('SpatialGraphView (thin React binding)', () => {
  it('mounts once per store, syncs controlled props and cleans up under StrictMode', async () => {
    const dom = fakeDom()
    const store = graph()
    const renderers: (SpatialRenderer | null)[] = []
    const selections: unknown[] = []
    const element = (
      props: Partial<React.ComponentProps<typeof SpatialGraphView>>
    ) =>
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(SpatialGraphView, {
          graph: store,
          binding,
          onRenderer: (renderer: SpatialRenderer | null) =>
            renderers.push(renderer),
          onSelectionChange: (node: { id: unknown } | null) =>
            selections.push(node?.id ?? null),
          ...props
        })
      )
    let root!: ReturnType<typeof create>
    await act(async () => {
      root = create(element({ selectedId: 'a' }), {
        createNodeMock: () => dom.container
      })
    })
    // StrictMode mounts, disposes and mounts again: exactly one live renderer remains.
    const live = renderers.filter(
      (entry): entry is SpatialRenderer => entry !== null
    )
    expect(live.at(-1)!.disposed).toBe(false)
    expect(live.slice(0, -1).every((entry) => entry.disposed)).toBe(true)
    expect(dom.children.size).toBe(2)
    const renderer = live.at(-1)!
    expect(renderer.getSelection()?.id).toBe('a')

    await act(async () =>
      root.update(element({ selectedId: 'b', highlight: ['b'] }))
    )
    expect(renderer.getSelection()?.id).toBe('b')
    expect(renderer.getHighlight()).toEqual(['b'])

    const camera = { ...renderer.getCamera(), yaw: 1 }
    await act(async () => root.update(element({ selectedId: 'b', camera })))
    expect(renderer.getCamera().yaw).toBeCloseTo(1)

    const layers = {
      kind: 'layers' as const,
      layers: [
        { id: 'one', label: 'One' },
        { id: 'two', label: 'Two' }
      ],
      layerOf: (node: { attributes: Record<string, unknown> }) =>
        node.attributes.tier as string
    }
    await act(async () =>
      root.update(element({ selectedId: 'b', camera, binding: layers }))
    )
    expect(renderer.getScene().kind).toBe('layers')
    expect(store.getNode('a')!.position).toEqual({ x: 0, y: 0 })

    await act(async () => root.unmount())
    expect(renderer.disposed).toBe(true)
    expect(renderers.at(-1)).toBeNull()
    expect(dom.children.size).toBe(0)
    expect([...dom.listeners.values()].every((count) => count === 0)).toBe(true)
    expect(selections).toContain('b')
  })
})
