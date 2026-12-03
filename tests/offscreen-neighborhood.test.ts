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
  points: readonly (readonly [string, number, number])[]
): RenderSnapshot {
  const viewport = createViewport({ width: 300, height: 200, zoom: 2 })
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
