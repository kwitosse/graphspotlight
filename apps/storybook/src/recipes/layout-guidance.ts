import { createGraphStore, type Point } from '@graphspotlight/core'
import {
  createConcentricLayout,
  createForceLayout,
  createRadialLayout,
  createTreeLayout,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'

export const guidanceShapes = {
  star: {
    name: 'Star',
    preset: 'Rooted radial',
    explanation:
      'Keep the known hub in the center and put its spokes on one ring.'
  },
  tree: {
    name: 'Tree',
    preset: 'Top-to-bottom tree',
    explanation:
      'Keep the known root above its dependency branches in depth order.'
  },
  cycle: {
    name: 'Cycle',
    preset: 'Single concentric ring',
    explanation:
      'Give the cohort equal prominence on one ring. The fixture keys follow the cycle order.'
  }
} as const

export type GuidanceShape = keyof typeof guidanceShapes
export const guidanceSeeds = [20260910, 82] as const
export const guidanceVariants = {
  short: 'Force · 12 ticks',
  long: 'Force · 60 ticks',
  preset: 'Shape preset'
} as const
export type GuidanceVariant = keyof typeof guidanceVariants

const keys = Array.from({ length: 9 }, (_, index) => String(index + 1))
export const guidanceBody = { width: 32, height: 32, padding: 3 } as const

export function createGuidanceFixture(shape: GuidanceShape, seed: number) {
  if (!Object.hasOwn(guidanceShapes, shape))
    throw new RangeError('Unknown fixture shape.')
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Fixture seed must be an unsigned 32-bit integer.')

  let state = seed
  const offset = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return (state % 13) - 6
  }
  const graph = {
    nodes: keys.map((id, index) => ({
      id,
      label: id,
      position: {
        x: ((index % 3) - 1) * 36 + offset(),
        y: (Math.floor(index / 3) - 1) * 29 + offset()
      }
    })),
    edges: keys.flatMap((id, index) => {
      if (shape === 'cycle')
        return [
          {
            source: id,
            target: keys[(index + 1) % keys.length],
            directed: false
          }
        ]
      if (index === 0) return []
      const parent = shape === 'star' ? 0 : Math.floor((index - 1) / 2)
      return [{ source: keys[parent], target: id, directed: shape === 'tree' }]
    })
  }
  const snapshot = createGraphStore(graph).snapshot()
  const { width, height, padding } = guidanceBody
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: { width, height },
      padding: { top: padding, right: padding, bottom: padding, left: padding }
    })),
    labels: []
  }

  return { shape, seed, graph, snapshot, geometry }
}

export type GuidanceFixture = ReturnType<typeof createGuidanceFixture>

export interface GuidancePoint {
  readonly id: string
  readonly position: Point
}

export function runGuidanceLayout(
  fixture: GuidanceFixture,
  variant: GuidanceVariant
) {
  const { snapshot, geometry, shape, seed } = fixture
  if (variant === 'short' || variant === 'long') {
    const { width, height, padding } = guidanceBody
    return createForceLayout({
      seed,
      iterations: variant === 'short' ? 12 : 60,
      linkDistance: 68,
      chargeStrength: -100,
      collisionRadius: Math.hypot(width / 2 + padding, height / 2 + padding)
    }).run(snapshot)
  }
  if (variant !== 'preset') throw new RangeError('Unknown layout variant.')
  const rootId = keys[0]
  const layout =
    shape === 'star'
      ? createRadialLayout({ rootId, traversal: 'undirected' })
      : shape === 'tree'
        ? createTreeLayout({
            rootIds: [rootId],
            traversal: 'outgoing',
            mode: 'strict',
            direction: 'TB'
          })
        : createConcentricLayout({ metric: () => 1 })
  return layout.run(snapshot, { geometry })
}

export function measureGuidance(
  start: readonly GuidancePoint[],
  positions: readonly GuidancePoint[]
) {
  const byId = new Map(positions.map(({ id, position }) => [id, position]))
  if (positions.length !== start.length || byId.size !== positions.length)
    throw new Error('Expected one position per input node.')
  const ordered = start.map(({ id }) => {
    const point = byId.get(id)
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new Error('Expected a finite position for ' + id + '.')
    byId.delete(id)
    return point
  })

  const { width, height, padding } = guidanceBody
  let overlaps = 0
  let pairs = 0
  let displacement = 0
  let maxDrift = 0
  for (const [index, point] of ordered.entries()) {
    const origin = start[index].position
    const drift = Math.hypot(point.x - origin.x, point.y - origin.y)
    displacement += drift
    maxDrift = Math.max(maxDrift, drift)
    for (let j = 0; j < index; j += 1) {
      const other = ordered[j]
      pairs += 1
      if (
        Math.abs(point.x - other.x) < width + 2 * padding &&
        Math.abs(point.y - other.y) < height + 2 * padding
      )
        overlaps += 1
    }
  }
  return {
    overlaps,
    pairs,
    meanDrift: start.length ? displacement / start.length : 0,
    maxDrift
  }
}

export function compareGuidance(shape: GuidanceShape, seed: number) {
  const fixture = createGuidanceFixture(shape, seed)
  const start = fixture.graph.nodes
  const variants: readonly GuidanceVariant[] = ['short', 'long', 'preset']
  const results = variants.map((variant) => {
    const placements = runGuidanceLayout(fixture, variant).positions
    const positions = placements.map(({ id, position }) => ({
      id: String(id),
      position
    }))
    return { variant, positions, quality: measureGuidance(start, positions) }
  })
  return {
    graph: fixture.graph,
    shape,
    seed,
    inputQuality: measureGuidance(start, start),
    results
  }
}
