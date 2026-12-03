// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  screenToWorld,
  worldToScreen,
  type GraphLayerMountContext,
  type RenderNode,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  createOffscreenNeighborLayer,
  offscreenNeighbors,
  placeNeighborHints
} from '../apps/storybook/src/recipes/offscreen-neighborhood'

function scene(
  points: readonly (readonly [string, number, number])[],
  viewport = createViewport({ width: 300, height: 200, zoom: 2 })
): RenderSnapshot {
  const node = (id: string, x: number, y: number): RenderNode => ({
    id,
    key: id,
    label: id,
    position: screenToWorld(viewport, { x, y }),
    radius: 10,
    size: { width: 20, height: 20 },
    attributes: {},
    needsLayout: false,
    style: { ...DEFAULT_RENDER_THEME.node, strokeWidth: 4 }
  })
  const anchor = node('a', 150, 100)
  const targets = points.map(([id, x, y]) => node(id, x, y))
  return {
    viewport,
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: [anchor, ...targets],
    edges: targets.map((target) => ({
      id: target.id,
      key: target.key,
      sourceId: anchor.id,
      sourceKey: anchor.key,
      sourcePoint: anchor.position,
      targetId: target.id,
      targetKey: target.key,
      targetPoint: target.position,
      directed: true,
      attributes: {},
      style: DEFAULT_RENDER_THEME.edge
    })),
    labels: []
  }
}

it('checks the circular body against the viewport edge and corner at the current zoom', () => {
  const snapshot = scene([
    ['inside', 100, 100],
    ['clipped', 321, 150],
    ['touching', 322, 150],
    ['outside', 323, 150],
    ['corner-clipped', 315, 215],
    ['corner-outside', 316, 216]
  ])
  expect(offscreenNeighbors(snapshot, 'a').map(({ id }) => id)).toEqual([
    'outside',
    'corner-outside'
  ])
  expect(offscreenNeighbors(snapshot, null)).toEqual([])
  expect(offscreenNeighbors(snapshot, 'absent')).toEqual([])
})

it('keeps painted square and measured rectangle corners visible', () => {
  const viewport = createViewport({ width: 390, height: 320, zoom: 1 })
  const snapshot = scene(
    [
      ['square-clipped', 406, 336],
      ['square-two-pixels-inside', 408, 338],
      ['square-outside', 411, 341],
      ['square-stroke', 411, 341],
      ['measured-clipped', 427, 332],
      ['measured-outside', 431, 332]
    ],
    viewport
  )
  const nodes = snapshot.nodes.map((node): RenderNode => ({
    ...node,
    radius: 20,
    boundary: node.key.startsWith('measured') ? 'rectangle' : undefined,
    size: { width: 80, height: 30 },
    style: {
      ...node.style,
      shape: 'square',
      strokeWidth: node.key === 'square-stroke' ? 4 : 0
    }
  }))
  expect(
    offscreenNeighbors({ ...snapshot, nodes }, 'a').map(({ id }) => id)
  ).toEqual(['square-outside', 'measured-outside'])
})

it.each([
  {
    shape: 'diamond',
    strokeWidth: 0,
    inside: [
      [4, 4],
      [10, 10],
      [20, 0]
    ],
    outside: [
      [16, 16],
      [11, 10],
      [20.25, 0]
    ]
  },
  {
    shape: 'diamond',
    strokeWidth: 4,
    inside: [
      [11, 11],
      [22.75, 0]
    ],
    outside: [
      [12, 11],
      [23, 0]
    ]
  },
  {
    shape: 'rounded-rect',
    strokeWidth: 0,
    inside: [
      [18, 18],
      [20, 15]
    ],
    outside: [
      [19, 19],
      [20.25, 0]
    ]
  },
  {
    shape: 'rounded-rect',
    strokeWidth: 4,
    inside: [
      [19, 19],
      [22, 15]
    ],
    outside: [
      [20, 20],
      [22.25, 0]
    ]
  }
] as const)(
  'follows the $shape contour at a corner with a $strokeWidth px stroke',
  ({ shape, strokeWidth, inside, outside }) => {
    const viewport = createViewport({ width: 390, height: 320, zoom: 2 })
    const snapshot = scene(
      [
        ...inside.map(
          ([x, y], i) => [`inside-${i}`, 390 + x, 320 + y] as const
        ),
        ...outside.map(
          ([x, y], i) => [`outside-${i}`, 390 + x, 320 + y] as const
        )
      ],
      viewport
    )
    const nodes = snapshot.nodes.map((node) => ({
      ...node,
      style: { ...node.style, shape, strokeWidth }
    }))
    expect(
      offscreenNeighbors({ ...snapshot, nodes }, 'a').map(({ id }) => id)
    ).toEqual(outside.map((_, i) => `outside-${i}`))
  }
)

it('uses the supplied screen bounds for a custom body', () => {
  const snapshot = scene([['custom', 316, 216]])
  const customBounds = new Map([
    ['custom', { minX: 296, minY: 196, maxX: 336, maxY: 236 }]
  ])
  expect(offscreenNeighbors(snapshot, 'a')).toHaveLength(1)
  expect(offscreenNeighbors(snapshot, 'a', customBounds)).toEqual([])
  customBounds.set('custom', { minX: 301, minY: 196, maxX: 336, maxY: 236 })
  expect(offscreenNeighbors(snapshot, 'a', customBounds)).toHaveLength(1)
})

it.each([390, 1280])(
  'uses the actual viewport edge at %ipx after panning the anchor near the top',
  (width) => {
    const viewport = createViewport({ width, height: 320, zoom: 1 })
    const snapshot = scene(
      [
        ['archive', width / 2 + 820, 22],
        ['gateway', width / 2 + 960, 22]
      ],
      viewport
    )
    const result = placeNeighborHints(
      offscreenNeighbors(snapshot, 'a'),
      { x: width / 2, y: 22 },
      viewport,
      3
    )
    expect(result.hints).toHaveLength(1)
    expect(result.hints[0]).toMatchObject({
      side: 'right',
      point: { x: width - 80, y: 30 },
      targets: [{ id: 'archive' }, { id: 'gateway' }]
    })
  }
)

it('bounds dense hints and preserves every target in exactly one control', () => {
  const snapshot = scene([
    ...Array.from(
      { length: 20 },
      (_, i) => [`east-${i}`, 500 + i, 100] as const
    ),
    ['west', -100, 100],
    ['north', 150, -100],
    ['south', 150, 350]
  ])
  const targets = offscreenNeighbors(snapshot, 'a')
  for (const limit of [1, 2, 3]) {
    const { hints } = placeNeighborHints(
      targets,
      { x: 150, y: 100 },
      snapshot.viewport,
      limit
    )
    expect(hints).toHaveLength(limit)
    expect(hints.filter((hint) => hint.collective)).toHaveLength(1)
    expect(
      hints.flatMap((hint) => hint.targets.map(({ id }) => id)).sort()
    ).toEqual(targets.map(({ id }) => id).sort())
  }
})

it('releases controls and their listeners when the anchor disappears or the layer is disposed', () => {
  const snapshot = scene([['outside', 400, 100]])
  const fallback = document.createElement('button')
  const root = document.createElement('div')
  document.body.append(fallback, root)
  const onActivate = vi.fn()
  const recipe = createOffscreenNeighborLayer({
    anchorId: 'a',
    focusFallback: fallback,
    maxHints: 3,
    onActivate
  })
  const cleanups: (() => void)[] = []
  const lifetime = new AbortController()
  const context: GraphLayerMountContext = {
    snapshot,
    viewport: snapshot.viewport,
    worldToScreen: (point) => worldToScreen(snapshot.viewport, point),
    screenToWorld: (point) => screenToWorld(snapshot.viewport, point),
    invalidate: vi.fn(),
    signal: lifetime.signal,
    onCleanup: (cleanup) => cleanups.push(cleanup)
  }
  try {
    recipe.layer.mount(root, context)
    recipe.layer.update?.(root, context)
    const first = root.querySelector('button')!
    first.focus()
    const noAnchor = { ...snapshot, nodes: snapshot.nodes.slice(1) }
    recipe.layer.update?.(root, { ...context, snapshot: noAnchor })
    expect(root.children).toHaveLength(0)
    expect(document.activeElement).toBe(fallback)
    root.append(first)
    first.click()
    expect(onActivate).not.toHaveBeenCalled()
    first.remove()

    recipe.layer.update?.(root, context)
    const active = root.querySelector('button')!
    active.click()
    expect(onActivate).toHaveBeenCalledOnce()
    expect(onActivate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'outside' })
    )

    lifetime.abort()
    for (const cleanup of cleanups) cleanup()
    expect(root.children).toHaveLength(0)
    root.append(active)
    active.click()
    expect(onActivate).toHaveBeenCalledOnce()
    recipe.setAnchor(null)
    expect(context.invalidate).not.toHaveBeenCalled()
  } finally {
    root.remove()
    fallback.remove()
  }
})
