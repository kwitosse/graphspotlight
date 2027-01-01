import { describe, expect, it } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createViewport,
  mergeInteractionRenderState,
  resolveRenderLabelLayouts,
  resolveVisibleLabelIds,
  type PositionedRenderLabel,
  type RenderLabelLayoutOptions,
  type RenderSnapshot
} from '@graphspotlight/renderer'

type Options = NonNullable<Parameters<typeof createGraphEngine>[0]>

function snapshotOf(options: Options, zoom = 1): RenderSnapshot {
  let latest: RenderSnapshot | undefined
  const engine = createGraphEngine({
    viewport: createViewport({ width: 600, height: 400, zoom }),
    ...options,
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => {
        latest = snapshot
      },
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return latest!
}

const layout = (snapshot: RenderSnapshot, options?: RenderLabelLayoutOptions) =>
  resolveRenderLabelLayouts(
    snapshot,
    (text) => ({ width: text.length * 7 }),
    options
  ).labels

const box = ({ screenPoint, textLayout }: PositionedRenderLabel) => ({
  left: screenPoint.x - textLayout.width / 2,
  right: screenPoint.x + textLayout.width / 2,
  top: screenPoint.y - textLayout.height / 2,
  bottom: screenPoint.y + textLayout.height / 2
})
type Box = ReturnType<typeof box>
const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

describe('labels around an active node', () => {
  const ids = Array.from({ length: 24 }, (_, index) => `n${index}`)
  const graph = {
    nodes: [
      // As large as its neighbors, or it would cover all of them.
      { id: 'hub', label: 'The hub', size: 32, position: { x: 0, y: 0 } },
      ...ids.map((id, index) => ({
        id,
        label: `Neighbor ${id}`,
        position: { x: (index % 6) * 22 - 55, y: Math.floor(index / 6) * 9 }
      }))
    ],
    edges: ids.map((id) => ({ id: `e${id}`, source: 'hub', target: id }))
  }

  it.each(['hoveredNodeId', 'focusedNodeId', 'selectedNodeIds'] as const)(
    'show the node itself and neighbors only where there is room (%s)',
    (state) => {
      const labels = layout(
        snapshotOf({
          graph,
          interaction: mergeInteractionRenderState({
            [state]: state === 'selectedNodeIds' ? ['hub'] : 'hub',
            highlightedNodeIds: ['hub', ...ids]
          })
        })
      )
      expect(labels[0].ownerId).toBe('hub')
      expect(labels.length).toBeGreaterThan(1)
      expect(labels.length).toBeLessThan(ids.length)
      const boxes = labels.map(box)
      boxes.forEach((a, index) =>
        boxes.slice(index + 1).forEach((b) => expect(overlap(a, b)).toBe(false))
      )
    }
  )

  it('show every selected node, even where names overlap', () => {
    const labels = layout(
      snapshotOf({
        graph,
        interaction: mergeInteractionRenderState({ selectedNodeIds: ids })
      })
    )
    const shown = new Set(labels.map(({ ownerId }) => ownerId))
    expect(ids.every((id) => shown.has(id))).toBe(true)
  })
})

describe('edge labels and nodes', () => {
  const between = (blocker: { x: number; y: number } | null, span = 200) =>
    snapshotOf({
      graph: {
        nodes: [
          { id: 'a', position: { x: -span, y: 0 } },
          { id: 'b', position: { x: span, y: 0 } },
          ...(blocker ? [{ id: 'c', position: blocker }] : [])
        ],
        edges: [{ id: 'ab', source: 'a', target: 'b', label: 'publishes' }]
      }
    })
  const node = (x: number, y: number) => ({
    left: 300 + x - 16,
    right: 300 + x + 16,
    top: 200 + y - 16,
    bottom: 200 + y + 16
  })

  it('stay in the middle of an edge that has room', () => {
    expect(layout(between(null))[0].screenPoint.x).toBeCloseTo(300, 0)
  })

  it('move along the edge, away from a node', () => {
    const blocker = { x: 0, y: 12 }
    const [label] = layout(between(blocker))
    expect(overlap(box(label), node(blocker.x, blocker.y))).toBe(false)
    expect(label.screenPoint.y).toBeCloseTo(200, 0)
    const [covering] = layout(between(blocker), { avoidNodeOverlap: false })
    expect(covering.screenPoint.x).toBeCloseTo(300, 0)
  })

  it('may touch the two nodes they belong to, but no other', () => {
    expect(layout(between(null, 40))).toHaveLength(1)
    expect(layout(between({ x: 0, y: 12 }, 40))).toHaveLength(0)
  })
})

describe('labels of merged edges', () => {
  const options: Options = {
    graph: {
      nodes: [
        { id: 'a', position: { x: -280, y: 0 } },
        { id: 'b', position: { x: 80, y: 0 } },
        { id: 'c', position: { x: 280, y: 0 } }
      ],
      edges: [
        { id: '1', source: 'a', target: 'b', label: 'one' },
        { id: '2', source: 'a', target: 'b', label: 'two' },
        { id: '3', source: 'b', target: 'c', label: 'one long label' }
      ]
    },
    viewEdgeAggregation: {
      id: 'all',
      key: () => ['all'],
      label: ({ count }) => `${count} links`
    }
  }
  const shown = (zoom: number, labels?: RenderLabelLayoutOptions) =>
    layout(snapshotOf(options, zoom), labels)
      .map(({ text }) => text)
      .sort()

  it('stay visible as long as node names do', () => {
    expect(shown(1)).toEqual(['2 links', 'one long label'])
    expect(shown(0.4)).toEqual(['2 links'])
    expect(
      shown(0.4, { mode: 'placement', minZoom: 0.3, maxPlacementMs: 10_000 })
    ).toEqual(['2 links'])
    expect(shown(0.3)).toEqual([])
  })

  it('follow a threshold of the application', () => {
    expect(shown(0.4, { edgeMinZoom: 0.5 })).toEqual([])
    expect(shown(0.4, { edgeMinZoom: 0.2 })).toEqual([
      '2 links',
      'one long label'
    ])
    expect(resolveVisibleLabelIds(snapshotOf(options, 0.4))).toHaveLength(1)
  })
})

describe('reading direction of labels', () => {
  it.each([
    ['בנק הפועלים!', 'rtl'],
    ['مرحبا بالعالم!', 'rtl'],
    ['12: שלום', 'rtl'],
    ['ACME (בנק)', 'ltr'],
    ['Plain name!', 'ltr'],
    ['12!', 'ltr']
  ])('comes from the first letter of %s', (label, direction) => {
    const graph = {
      nodes: [{ id: 'a', label, position: { x: 0, y: 0 } }],
      edges: []
    }
    expect(layout(snapshotOf({ graph }))[0].textLayout.direction).toBe(
      direction
    )
    expect(
      layout(snapshotOf({ graph, theme: { label: { direction: 'ltr' } } }))[0]
        .textLayout.direction
    ).toBe('ltr')
  })
})
