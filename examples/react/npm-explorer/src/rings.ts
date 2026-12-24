import type { GraphLayout } from '@graphspotlight/layouts'
import type { NodeData } from './package-graph'

const GAP = 92
const ROOM = 18
const TURN = Math.PI * 2

/**
 * An own layout is an object with a `run` method. This one puts the package in
 * the middle and each level on its own ring, close to what asked for it.
 */
export const ringLayout: GraphLayout<NodeData> = {
  name: 'package-rings',
  configurationKey: '',
  run({ nodes, edges }) {
    const levels = Map.groupBy(nodes, ({ data }) => data!.depth)
    const depths = new Map(nodes.map(({ id, data }) => [id, data!.depth]))
    const sources = Map.groupBy(edges, ({ target }) => target)
    const targets = Map.groupBy(edges, ({ source }) => source)
    const angles = new Map(nodes.map(({ id }) => [id, 0]))
    const radii = new Map<number, number>([[0, 0]])

    let radius = 0
    for (const depth of [...levels.keys()].sort((a, b) => a - b)) {
      const level = levels.get(depth)!
      if (depth === 0) continue
      const length = level.reduce(
        (sum, { data }) => sum + 2 * data!.radius + ROOM,
        0
      )
      radius = Math.max(radius + GAP, length / TURN)
      radii.set(depth, radius)

      // Aim at the middle of the packages one level up. The first ring has only
      // the center above it, so packages with many followers are spread out.
      const wish = new Map(
        level.map(({ id }, index) => {
          const above = (sources.get(id) ?? []).filter(
            ({ source }) => depths.get(source) === depth - 1
          )
          return [
            id,
            depth === 1
              ? (index / level.length) * TURN
              : middle(above.map(({ source }) => angles.get(source)!))
          ]
        })
      )
      const order =
        depth === 1
          ? alternate(level, ({ id }) => targets.get(id)?.length ?? 0)
          : [...level].sort((a, b) => wish.get(a.id)! - wish.get(b.id)!)
      const widths = order.map(({ data }) => (2 * data!.radius + ROOM) / radius)
      const placed =
        depth === 1
          ? spread(widths)
          : separate(
              order.map(({ id }) => wish.get(id)!),
              widths
            )
      order.forEach(({ id }, index) => angles.set(id, placed[index]!))
    }

    const positions = nodes.map(({ id, key, data }) => {
      const angle = angles.get(id)! - TURN / 4
      const distance = radii.get(data!.depth)!
      return {
        id,
        key,
        position: {
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance
        }
      }
    })
    const xs = positions.map(({ position }) => position.x)
    const ys = positions.map(({ position }) => position.y)
    const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
    const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
    return {
      positions,
      bounds: {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY
      }
    }
  }
}

function middle(angles: number[]): number {
  const x = angles.reduce((sum, angle) => sum + Math.cos(angle), 0)
  const y = angles.reduce((sum, angle) => sum + Math.sin(angle), 0)
  return (Math.atan2(y, x) + TURN) % TURN
}

/** Puts busy packages between quiet ones, so that their followers have room. */
function alternate<T>(items: readonly T[], amount: (item: T) => number): T[] {
  const sorted = [...items].sort((a, b) => amount(b) - amount(a))
  const busy = sorted.filter((item) => amount(item) > 0)
  const quiet = sorted.slice(busy.length)
  return busy
    .flatMap((item, index) => [
      item,
      ...quiet.filter((_, at) => at % busy.length === index)
    ])
    .concat(busy.length ? [] : quiet)
}

function spread(widths: number[]): number[] {
  const extra =
    (TURN - widths.reduce((sum, width) => sum + width, 0)) / widths.length
  let at = 0
  return widths.map((width) => {
    const angle = at + width / 2
    at += width + extra
    return angle
  })
}

/** Moves neighbors apart until nobody overlaps, as little as possible. */
function separate(wishes: number[], widths: number[]): number[] {
  const angles = [...wishes]
  const count = angles.length
  if (count < 2) return angles
  for (let round = 0; round < 400; round++) {
    let moved = 0
    for (let index = 0; index < count; index++) {
      const next = (index + 1) % count
      const distance = angles[next]! - angles[index]! + (next === 0 ? TURN : 0)
      const missing = (widths[index]! + widths[next]!) / 2 - distance
      if (missing <= 1e-4) continue
      angles[index]! -= missing / 2
      angles[next]! += missing / 2
      moved = Math.max(moved, missing)
    }
    if (moved < 1e-3) break
  }
  return angles
}
