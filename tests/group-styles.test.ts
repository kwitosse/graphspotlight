import { describe, expect, it, vi } from 'vitest'
import type { GraphNode, RawGraph } from '@graphspotlight/core'
import {
  captureSavedView,
  createGraphEngine,
  createGroupBackgroundLayer,
  groupViewNodeId,
  restoreSavedView,
  type GraphGroupStyle,
  type GraphViewGroup
} from '@graphspotlight/engine'
import { isSameGroup } from '@graphspotlight/engine/internal'
import {
  screenToWorld,
  worldToScreen,
  type GraphLayerContext,
  type RenderSnapshot
} from '@graphspotlight/renderer'

interface Service {
  readonly cost: number
}
const graph = {
  nodes: [
    { id: 'api', position: { x: 0, y: 0 }, data: { cost: 20 } },
    { id: 'jobs', position: { x: 100, y: 0 }, data: { cost: 22 } },
    { id: 'shop', position: { x: 300, y: 0 }, data: { cost: 5 } }
  ],
  edges: [{ source: 'shop', target: 'api' }]
}
const sum = (nodes: readonly GraphNode<Service>[]) =>
  `${nodes.reduce((total, { data }) => total + (data?.cost ?? 0), 0)} € a day`
const backend: GraphViewGroup = {
  id: 'backend',
  label: 'Backend',
  nodeIds: ['api', 'jobs'],
  style: {
    color: '#0f766e',
    strokeWidth: 2,
    strokeDash: [6, 4],
    label: { color: '#115e59', fontSize: 16, fontWeight: 700 }
  }
}
/** An engine without a canvas, and what its layers get when it draws. */
function createDrawnGraph(graph: RawGraph) {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(next) {
        snapshot = next
      }
    }
  })
  const context = (): GraphLayerContext => {
    engine.render()
    const viewport = engine.getViewport()
    return {
      snapshot,
      viewport,
      worldToScreen: (point) => worldToScreen(viewport, point),
      screenToWorld: (point) => screenToWorld(viewport, point),
      invalidate: () => {}
    }
  }
  return { engine, context }
}

function setup() {
  const { engine, context } = createDrawnGraph(graph)
  const drawn = () =>
    createGroupBackgroundLayer({
      snapshot: () => engine.viewSnapshot(),
      labels: true
    }).svg!(context())
  return { engine, context, drawn }
}

describe('styles of groups', () => {
  it('draws each open group in its own style', () => {
    const { engine, drawn } = setup()
    engine.setViewGroups({
      groups: [backend, { id: 'plain', nodeIds: ['shop'] }]
    })
    const [box, , name, plain, , plainName] = drawn()
    expect(box).toMatchObject({
      fill: 'rgba(15,118,110,0.1)',
      stroke: 'rgba(15,118,110,0.6)',
      strokeWidth: 2,
      strokeDash: [6, 4]
    })
    expect(name).toMatchObject({
      text: 'Backend',
      fill: '#115e59',
      fontSize: 16,
      fontWeight: 700
    })
    expect(plain).toMatchObject({
      fill: 'rgba(80,120,200,0.08)',
      strokeWidth: 1
    })
    expect(plain).not.toHaveProperty('strokeDash')
    expect(plainName).toMatchObject({ fontSize: 12 })
    engine.destroy()
  })

  it('prefers an exact fill and border over the group color', () => {
    const { engine, drawn } = setup()
    const style: GraphGroupStyle = {
      color: '#0f766e',
      fill: 'white',
      stroke: 'black'
    }
    engine.setViewGroups({ groups: [{ ...backend, style }] })
    expect(drawn()[0]).toMatchObject({ fill: 'white', stroke: 'black' })
    expect(engine.viewSnapshot().groups![0]!.style).toEqual(style)
    engine.destroy()
  })

  it('keeps the paths through hidden nodes on the edge of a closed group', () => {
    const { engine } = createDrawnGraph({
      nodes: [{ id: 'shop' }, { id: 'queue' }, { id: 'jobs' }],
      edges: [
        { id: 'in', source: 'shop', target: 'queue' },
        { id: 'out', source: 'queue', target: 'jobs' }
      ]
    })
    engine.setViewFilters([
      {
        id: 'no-queue',
        kind: 'node-filter',
        predicate: ({ id }) => id !== 'queue'
      }
    ])
    engine.setViewProjection({
      id: 'through',
      terminalNodeIds: ['shop', 'jobs'],
      viaNodeIds: ['queue'],
      edgeIds: ['in', 'out']
    })
    engine.setViewGroups({
      groups: [{ id: 'workers', nodeIds: ['jobs'] }],
      collapsedGroupIds: ['workers']
    })
    const [edge] = engine.viewSnapshot().provenance.edges
    if (edge?.kind !== 'aggregate') throw new Error('Expected a merged edge.')
    expect(edge.projections?.[0]?.witness.nodeKeys).toEqual([
      'shop',
      'queue',
      'jobs'
    ])
    engine.destroy()
  })

  it('fills the node of a closed group with its color', () => {
    const { engine, context } = setup()
    const close = (group: GraphViewGroup) => {
      engine.setViewGroups({
        groups: [group],
        collapsedGroupIds: ['backend']
      })
      return context().snapshot.nodes.find(
        ({ id }) => id === groupViewNodeId('backend')
      )!.style.fill
    }
    expect(close(backend)).toBe('#0f766e')
    // What the app set on the node itself wins.
    expect(
      close({
        ...backend,
        attributes: { 'graphora:style': { fill: '#111111' } }
      })
    ).toBe('#111111')
    engine.destroy()
  })

  it('summarizes the visible nodes of a closed group and follows the data', () => {
    const { engine } = setup()
    const label = () =>
      engine
        .viewSnapshot()
        .nodes.find(({ id }) => id === groupViewNodeId('backend'))?.label
    engine.setViewGroups({
      groups: [{ ...backend, summary: sum }],
      collapsedGroupIds: ['backend']
    })
    expect(label()).toBe('Backend\n42 € a day')
    expect(engine.viewSnapshot().groups![0]!.label).toBe('Backend')
    engine.loadGraph({
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === 'api' ? { ...node, data: { cost: 1 } } : node
      )
    })
    expect(label()).toBe('Backend\n23 € a day')
    engine.setViewFilters([
      {
        id: 'no-jobs',
        kind: 'node-filter',
        predicate: ({ id }) => id !== 'jobs'
      }
    ])
    expect(label()).toBe('Backend\n1 € a day')
    engine.destroy()
  })

  it('keeps style and summary when a saved view is restored', () => {
    const { engine, context } = setup()
    const groups = [{ ...backend, summary: sum }]
    engine.setViewGroups({ groups, collapsedGroupIds: ['backend'] })
    const view = JSON.parse(JSON.stringify(captureSavedView(engine)))
    expect(view.grouping.groups[0]).not.toHaveProperty('style')
    engine.setViewGroups({ groups })
    restoreSavedView(engine, view)
    const [node] = context().snapshot.nodes.filter(
      ({ id }) => id === groupViewNodeId('backend')
    )
    expect(node).toMatchObject({
      label: 'Backend\n42 € a day',
      style: { fill: '#0f766e' }
    })
    engine.destroy()
  })

  it.each([
    ['a color name', { color: 'teal' }, /hex or rgb/],
    ['a negative width', { strokeWidth: -1 }, /strokeWidth/],
    ['an endless dash', { strokeDash: [Infinity] }, /strokeDash/],
    ['tiny text', { label: { fontSize: 2 } }, /fontSize/]
  ])('rejects %s and keeps the groups before', (_, style, message) => {
    const { engine } = setup()
    engine.setViewGroups({ groups: [backend] })
    const before = engine.viewSnapshot()
    let error: unknown
    try {
      const result = engine.setViewGroups({ groups: [{ ...backend, style }] })
      if (!result.ok) error = result.error
    } catch (thrown) {
      error = thrown
    }
    expect(String(error)).toMatch(message)
    expect(engine.viewSnapshot()).toBe(before)
    engine.destroy()
  })

  it('treats equal styles as the same group, but not another summary', () => {
    const copy = { ...backend, style: structuredClone(backend.style!) }
    expect(isSameGroup(backend, copy)).toBe(true)
    expect(
      isSameGroup(backend, { ...backend, style: { color: '#000000' } })
    ).toBe(false)
    expect(isSameGroup(backend, { ...backend, summary: vi.fn() })).toBe(false)
  })
})
