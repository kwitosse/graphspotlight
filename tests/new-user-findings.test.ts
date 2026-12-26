// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  createGraphStructure,
  createGroupBackgroundLayer,
  createLayoutUpdateController
} from '../packages/engine/src/index.js'
import { getGraphLayers } from '../packages/engine/src/internal.js'
import { CanvasGraphRenderer } from '../packages/renderer/src/index.js'

const nodes = [
  { id: 'a', label: 'A', position: { x: -200, y: 0 } },
  { id: 'b', label: 'B', position: { x: 200, y: 0 } }
]
const hideNew = [
  {
    id: 'hide-new',
    kind: 'node-filter' as const,
    predicate: (node: { id: unknown }) => node.id !== 'new'
  }
]

describe('nodes added while a filter hides them', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  function setup(mode: 'new-nodes' | 'manual') {
    const engine = createGraphEngine({ graph: { nodes, edges: [] } })
    engine.setViewFilters(hideNew)
    const updates = createLayoutUpdateController(engine, {
      mode,
      insertion: {}
    })
    const add = async () => {
      engine.store.applyBatch([
        { type: 'add-node', node: { id: 'new' } },
        { type: 'add-edge', edge: { id: 'e', source: 'new', target: 'a' } }
      ])
      await vi.runAllTimersAsync()
    }
    const show = async () => {
      engine.setViewFilters([])
      await vi.runAllTimersAsync()
    }
    const position = () => engine.store.getNode('new')?.position ?? null
    return { engine, updates, add, show, position }
  }

  it('places them when the filter shows them and moves nothing else', async () => {
    const { engine, updates, add, show, position } = setup('new-nodes')
    await add()
    expect(updates.getState().reason).toBe('hidden-additions')
    expect(position()).toBeNull()
    await show()
    expect(position()).not.toBeNull()
    expect(engine.store.getNode('a')?.position).toEqual(nodes[0]!.position)
    expect(engine.store.getNode('b')?.position).toEqual(nodes[1]!.position)
    engine.destroy()
  })

  it('leaves them alone in manual mode', async () => {
    const { engine, add, show, position } = setup('manual')
    await add()
    await show()
    expect(position()).toBeNull()
    engine.destroy()
  })

  it('forgets a hidden node that the app removes or places itself', async () => {
    const { engine, updates, add, show, position } = setup('new-nodes')
    await add()
    engine.store.updateNodePosition('new', { x: 5, y: 6 })
    await show()
    expect(position()).toEqual({ x: 5, y: 6 })
    expect(updates.getState().status).not.toBe('applied')
    engine.destroy()
  })
})

describe('bounds of group boxes', () => {
  it('reports each open box and the name on its border', () => {
    const layer = createGroupBackgroundLayer({
      padding: 10,
      labels: true,
      snapshot: () =>
        ({
          groups: [
            {
              id: 'g',
              label: 'Team',
              collapsed: false,
              visibleNodeKeys: ['a']
            }
          ]
        }) as never
    })
    const context = {
      viewport: { zoom: 1 },
      snapshot: {
        theme: { label: { fontFamily: 'x' } },
        nodes: [
          {
            key: 'a',
            style: { visible: true, opacity: 1 },
            position: { x: 0, y: 0 },
            size: { width: 20, height: 20 }
          }
        ]
      }
    }
    const [box, name] = layer.bounds!(context as never)
    expect(box).toMatchObject({ x: -20, y: -20, width: 40, height: 40 })
    expect(name!.margin!.right).toBeGreaterThan(40)
  })
})

describe('fitting and exporting a graph with group boxes', () => {
  it('keeps the boxes inside the view and the image', () => {
    const context: unknown = new Proxy(
      {},
      {
        get: (_, key) =>
          key === 'measureText'
            ? (text: string) => ({ width: text.length * 6 })
            : () => undefined,
        set: () => true
      }
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as never
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,'
    )
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
    const renderer = new CanvasGraphRenderer()
    const engine = createGraphEngine({ renderer, graph: { nodes, edges: [] } })
    engine.mount(document.body.appendChild(document.createElement('div')))
    const plain = renderer.exportImage
    const structure = createGraphStructure({
      onChange: () => undefined,
      onCollapsedGroupsChange: () => undefined,
      onCollapsedNodesChange: () => undefined,
      onError: (error) => {
        throw error
      }
    })
    engine.render()
    const before = plain.call(renderer, { scope: 'graph', padding: 24 })
    const { viewGroups } = structure.update({
      groups: [{ id: 'g', label: 'Team', nodeIds: ['a', 'b'] }]
    })
    engine.setViewGroups(viewGroups)
    const unmount = structure.mount(engine, getGraphLayers(renderer))
    engine.render()
    const after = renderer.exportImage({ scope: 'graph', padding: 24 })
    expect(after.displayWidth).toBeGreaterThan(before.displayWidth + 40)
    expect(after.unboundedLayerIds).toBeUndefined()
    const none = renderer.exportImage({
      scope: 'graph',
      padding: 24,
      layers: 'none'
    })
    expect(none.displayWidth).toBe(before.displayWidth)

    // The box reaches 28 units beyond the nodes, which have a radius of 16.
    for (const view of [
      engine.fitToView({ extent: 'rendered', padding: 10 }),
      engine.getFitViewport({ extent: 'rendered', padding: 10 })
    ])
      expect((200 + 16 + 28) * view.zoom).toBeLessThanOrEqual(290.001)

    // The button of a small closed group leaves its middle free for a click.
    const closed = structure.update({
      groups: [{ id: 'g', label: 'Team', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['g']
    })
    engine.setViewGroups(closed.viewGroups)
    const [group] = engine.viewSnapshot().nodes
    engine.setViewport({ center: group!.position!, zoom: 0.5 })
    engine.render()
    const button = document.querySelector<HTMLElement>('[aria-expanded=false]')!
    const [, x, y] = /translate\(([\d.]+)px, ?([\d.]+)px\)/.exec(
      button.style.transform
    )!
    // The target is 24 CSS pixels wide and high.
    expect(Number(x) - 12).toBeGreaterThan(300)
    expect(Number(y) + 12).toBeLessThan(200)
    unmount()
    engine.destroy()
    vi.restoreAllMocks()
  })
})
