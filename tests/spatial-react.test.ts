import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'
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

  async function mount(
    props: Partial<React.ComponentProps<typeof SpatialGraphView>>
  ) {
    const dom = fakeDom()
    let renderer!: SpatialRenderer
    const element = (next: typeof props) =>
      React.createElement(SpatialGraphView, {
        graph: graph(),
        binding,
        onRenderer: (value: SpatialRenderer | null) => {
          if (value) renderer = value
        },
        ...props,
        ...next
      })
    let root!: ReturnType<typeof create>
    await act(async () => {
      root = create(element({}), { createNodeMock: () => dom.container })
    })
    dom.flush()
    return {
      renderer: () => renderer,
      async update(next: typeof props) {
        await act(async () => root.update(element(next)))
        dom.flush()
      },
      unmount: () => act(async () => root.unmount())
    }
  }

  it('applies a new theme, node size, color and label', async () => {
    const store = graph()
    const view = await mount({ graph: store })
    const renderer = view.renderer()
    const frame = renderer.getFrameStats()!.frame
    const readTheme = vi.fn(() => '#000000')
    const theme = {
      get background() {
        return readTheme()
      }
    }
    const nodeColor = vi.fn(() => '#123456')
    await view.update({ theme, nodeColor, nodeRadius: 40, label: 'Racks' })
    expect(view.renderer()).toBe(renderer)
    expect(renderer.getFrameStats()!.frame).toBeGreaterThan(frame)
    expect(readTheme).toHaveBeenCalled()
    expect(nodeColor).toHaveBeenCalled()
    expect(renderer.canvas.getAttribute('aria-label')).toBe('Racks')
    const { x, y } = renderer.project('a')!
    expect(renderer.pick({ x: x - 30, y })?.id).toBe('a')
    await view.unmount()
  })

  it('selects a controlled node that arrives after the first render', async () => {
    const store = createGraphStore<unknown, unknown>({ nodes: [], edges: [] })
    const view = await mount({ graph: store, selectedId: 'b' })
    expect(view.renderer().getSelection()).toBeNull()
    await act(async () => {
      store.loadGraph({
        nodes: [{ id: 'b', attributes: { x: 1, y: 2, z: 3 } }],
        edges: []
      })
    })
    expect(view.renderer().getSelection()?.id).toBe('b')
    await view.unmount()
  })
})
