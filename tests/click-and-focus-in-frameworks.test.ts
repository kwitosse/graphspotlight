// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGridLayout } from '@graphspotlight/layouts'

import {
  mounts,
  settle,
  useFrameworks,
  type Mounted
} from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

/** The center of the element, 300 and 200, is the origin of the graph. */
const camera = { center: { x: 0, y: 0 }, zoom: 1 }
const tree = {
  nodes: [
    { id: 'root', position: { x: -200, y: 0 } },
    { id: 'left', position: { x: 0, y: -80 } },
    { id: 'right', position: { x: 0, y: 80 } }
  ],
  edges: [
    { source: 'root', target: 'left' },
    { source: 'root', target: 'right' }
  ]
}
const pair = [{ id: 'pair', label: 'Pair', nodeIds: ['left', 'right'] }]

function send(type: string, x: number, y: number): void {
  document.querySelector('canvas')!.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y
    })
  )
}
async function click(x: number, y: number): Promise<void> {
  send('pointerdown', x, y)
  send('pointerup', x, y)
  await settle()
}
const visible = (graph: Mounted) =>
  graph
    .engine()
    .viewSnapshot()
    .nodes.map(({ id }) => String(id))
const surface = () => document.querySelector('canvas')!.parentElement!
const escape = () =>
  surface().dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  )

describe.each(mounts)('%s', (_name, mountGraph) => {
  it('opens and closes a branch with a click on its node', async () => {
    const nodeClick = vi.fn()
    const graph = await mountGraph(
      {
        graph: tree,
        defaultViewport: camera,
        collapsible: true,
        collapseOnClick: true
      },
      { nodeClick }
    )
    await click(100, 200)
    expect(visible(graph)).toEqual(['root'])
    expect(nodeClick).toHaveBeenCalledOnce()
    await click(100, 200)
    expect(visible(graph)).toHaveLength(3)
    // It has no children.
    await click(300, 120)
    expect(visible(graph)).toHaveLength(3)
    await graph.update({ collapseOnClick: false })
    await click(100, 200)
    expect(visible(graph)).toHaveLength(3)
  })

  it('follows edges that point to the parent', async () => {
    const graph = await mountGraph({
      graph: {
        nodes: tree.nodes,
        edges: tree.edges.map(({ source, target }) => ({
          source: target,
          target: source
        }))
      },
      defaultViewport: camera,
      collapsible: 'incoming',
      collapseOnClick: true
    })
    await click(300, 120)
    expect(visible(graph)).toHaveLength(3)
    await click(100, 200)
    expect(visible(graph)).toEqual(['root'])
  })

  it('closes a group with a click on its box and opens it on its node', async () => {
    const graph = await mountGraph({
      graph: tree,
      defaultViewport: camera,
      groups: pair,
      collapseOnClick: true
    })
    // The empty background around the box.
    await click(100, 350)
    expect(visible(graph)).toHaveLength(3)
    await click(300, 200)
    expect(visible(graph)).toHaveLength(2)
    const closed = graph
      .engine()
      .viewSnapshot()
      .nodes.find(({ id }) => id !== 'root')!
    await click(300 + closed.position!.x, 200 + closed.position!.y)
    expect(visible(graph)).toHaveLength(3)
  })

  it('leaves groups and branches alone without the option', async () => {
    const graph = await mountGraph({
      graph: tree,
      defaultViewport: camera,
      collapsible: true,
      groups: pair
    })
    await click(100, 200)
    await click(300, 200)
    expect(visible(graph)).toHaveLength(3)
  })

  it.each([
    [undefined, 1],
    [true, 1],
    [false, 0]
  ])(
    'runs the layout again after a branch closes (%s)',
    async (rearrangeOnCollapse, runs) => {
      const layout = createGridLayout()
      const graph = await mountGraph({
        graph: tree,
        layout,
        defaultViewport: camera,
        collapsible: true,
        collapsedNodeIds: [],
        ...(rearrangeOnCollapse !== undefined && { rearrangeOnCollapse })
      })
      const started = vi.spyOn(layout, 'run')
      await graph.update({ collapsedNodeIds: ['root'] })
      expect(visible(graph)).toEqual(['root'])
      expect(started).toHaveBeenCalledTimes(runs)
    }
  )

  it('takes the focus on a press, unless told not to', async () => {
    const field = document.body.appendChild(document.createElement('input'))
    try {
      const graph = await mountGraph({ graph: tree, defaultViewport: camera })
      field.focus()
      await click(100, 350)
      expect(document.activeElement).toBe(surface())
      await graph.update({ focusOnPointerDown: false })
      field.focus()
      await click(100, 350)
      expect(document.activeElement).toBe(field)
    } finally {
      field.remove()
    }
  })

  it('reports the start and every kind of end of a drag', async () => {
    const nodeDragLifecycle = vi.fn()
    await mountGraph(
      { graph: tree, defaultViewport: camera },
      { nodeDragLifecycle }
    )
    const drag = () => {
      send('pointerdown', 100, 200)
      send('pointermove', 130, 220)
      send('pointermove', 140, 230)
    }
    drag()
    send('pointerup', 140, 230)
    await settle()
    send('pointerdown', 140, 230)
    send('pointermove', 170, 250)
    escape()
    send('pointerup', 170, 250)
    await settle()
    const events = nodeDragLifecycle.mock.calls.map(([event]) => event)
    expect(events.map(({ phase }) => phase)).toEqual([
      'started',
      'completed',
      'started',
      'cancelled'
    ])
    expect(events[1]).toMatchObject({
      nodeId: 'root',
      screenPoint: { x: 140, y: 230 },
      position: { x: -160, y: 30 }
    })
    expect(events[3].reason).toBe('escape')
  })

  it('says why a camera move stopped', async () => {
    const panCancel = vi.fn()
    await mountGraph({ graph: tree, defaultViewport: camera }, { panCancel })
    send('pointerdown', 100, 350)
    send('pointermove', 150, 360)
    send('lostpointercapture', 150, 360)
    expect(panCancel.mock.calls).toEqual([['lost-pointer-capture']])
  })

  it('reports the camera move after a double click', async () => {
    const doubleClickZoomLifecycle = vi.fn()
    const graph = await mountGraph(
      {
        graph: tree,
        defaultViewport: camera,
        interactive: { doubleClickZoom: 2, doubleClickZoomDurationMs: 20 }
      },
      { doubleClickZoomLifecycle }
    )
    document.querySelector('canvas')!.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 350
      })
    )
    await vi.waitFor(() =>
      expect(
        doubleClickZoomLifecycle.mock.calls.map(([{ phase }]) => phase)
      ).toEqual(['started', 'completed'])
    )
    const [, [last]] = doubleClickZoomLifecycle.mock.calls as [
      unknown,
      [{ viewport: { zoom: number } }]
    ]
    expect(last.viewport.zoom).toBeGreaterThan(1)
    expect(graph.engine().getViewport().zoom).toBe(last.viewport.zoom)
  })
})
