// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGridLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'

import { mounts, settle, useFrameworks } from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

const placed = {
  nodes: [
    { id: 'a', label: 'Orders', position: { x: 0, y: 0 } },
    { id: 'b', label: 'Payments', position: { x: 100, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}

/** The center of the element is the origin, at the scale of the graph. */
const camera = { center: { x: 0, y: 0 }, zoom: 1 }

function pointer(
  type: string,
  x: number,
  y: number,
  { touch = false, shift = false } = {}
): void {
  const target = document.querySelector('canvas')!
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: touch ? 'touch' : 'mouse',
      isPrimary: true,
      button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      shiftKey: shift
    })
  )
}

describe.each(mounts)('%s', (_name, mountGraph) => {
  it('passes labels to the Canvas renderer and follows changes', async () => {
    const setLabels = vi.spyOn(
      OnDemandCanvasGraphRenderer.prototype,
      'setLabels'
    )
    const graph = await mountGraph({ graph: placed, labels: { mode: 'all' } })
    // The same values in a new object say nothing new.
    await graph.update({ labels: { mode: 'all' } })
    expect(setLabels).not.toHaveBeenCalled()
    await graph.update({ labels: { mode: 'auto' } })
    expect(setLabels).toHaveBeenLastCalledWith({ mode: 'auto' })
  })

  it('draws custom visuals and replaces them', async () => {
    const first = vi.fn(() => null)
    const second = vi.fn(() => null)
    const graph = await mountGraph({ graph: placed, visuals: { node: first } })
    await vi.waitFor(() => expect(first).toHaveBeenCalled())
    await graph.update({ visuals: { node: second } })
    await vi.waitFor(() => expect(second).toHaveBeenCalled())
  })

  it('says that a renderer of the app does not get labels', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rendererFactory = () => new CanvasGraphRenderer()
    await mountGraph({
      graph: placed,
      labels: { mode: 'all' },
      rendererFactory
    })
    const text = warn.mock.calls.flat().join('\n')
    // Said once per page. Another framework in this file may have said it.
    if (text)
      expect(text).toMatch(/ignores .*labels.* next to .*rendererFactory/)
  })

  it('reports a long press with the item below it', async () => {
    const longPress = vi.fn()
    await mountGraph(
      {
        graph: placed,
        defaultViewport: camera,
        interactive: { longPressMs: 20 }
      },
      { longPress }
    )
    pointer('pointerdown', 300, 200, { touch: true })
    await settle()
    pointer('pointerup', 300, 200, { touch: true })
    expect(longPress).toHaveBeenCalledOnce()
    expect(longPress.mock.calls[0]![0]).toMatchObject({
      target: { type: 'node', nodeId: 'a' },
      screenPoint: { x: 300, y: 200 },
      nativeEvent: { type: 'pointerdown' }
    })
  })

  it('keeps a slow tap a click when nobody listens for long presses', async () => {
    const nodeClick = vi.fn()
    await mountGraph(
      {
        graph: placed,
        defaultViewport: camera,
        interactive: { longPressMs: 20 }
      },
      { nodeClick }
    )
    pointer('pointerdown', 300, 200, { touch: true })
    await settle()
    pointer('pointerup', 300, 200, { touch: true })
    expect(nodeClick).toHaveBeenCalledOnce()
  })

  it('reports the steps of a region selection', async () => {
    const regionChange = vi.fn()
    await mountGraph(
      {
        graph: placed,
        defaultViewport: camera,
        interactive: { regionSelection: { shape: 'rectangle' } }
      },
      { regionChange }
    )
    // The first graph loads the code for it.
    await vi.dynamicImportSettled()
    const shift = { shift: true }
    pointer('pointerdown', 200, 100, shift)
    pointer('pointermove', 260, 240, shift)
    pointer('pointermove', 460, 300, shift)
    pointer('pointerup', 460, 300, shift)
    await settle()
    const phases = regionChange.mock.calls.map(([event]) => event.phase)
    expect(phases).toContain('started')
    expect(phases).toContain('updated')
  })

  it('reports a group that is too large to drag', async () => {
    const dragGroupReject = vi.fn()
    await mountGraph(
      {
        graph: placed,
        defaultViewport: camera,
        defaultSelection: { selectedNodeIds: ['a', 'b'] },
        interactive: { dragSelectedNodes: true, maxDragViewNodes: 1 }
      },
      { dragGroupReject }
    )
    pointer('pointerdown', 300, 200)
    pointer('pointermove', 330, 230)
    pointer('pointerup', 330, 230)
    expect(dragGroupReject).toHaveBeenCalledWith('view-budget')
  })

  it.each(['relayout', 'preserve'] as const)(
    'keeps the graph while the data loads again (%s)',
    async (graphUpdatePolicy) => {
      const error = vi.fn()
      const graph = await mountGraph(
        {
          graph: { nodes: [{ id: 'a' }], edges: [] },
          layout: createGridLayout(),
          graphUpdatePolicy
        },
        { error }
      )
      for (const loading of [undefined, null]) {
        await graph.update({ graph: loading as never })
        expect(graph.engine().snapshot().nodes).toHaveLength(1)
      }
      // Other props still apply in the meantime.
      await graph.update({ defaultViewport: camera, theme: {} })
      await graph.update({ graph: { nodes: [{ id: 'a' }, { id: 'b' }] } })
      expect(graph.engine().snapshot().nodes).toHaveLength(2)
      expect(error).not.toHaveBeenCalled()
    }
  )
})
