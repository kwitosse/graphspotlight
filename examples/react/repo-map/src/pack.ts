import type { MapFile } from './map'
import { folderOf } from './paths'

export interface Circle {
  x: number
  y: number
  r: number
}
export interface Bubble extends Circle {
  path: string
  /** The name on the map. Empty when it would say nothing new. */
  label: string
  depth: number
  files: number
}
export interface Packing {
  files: ReadonlyMap<string, Circle>
  /** Folders, outer ones first. */
  bubbles: Bubble[]
}
interface Folder {
  path: string
  label: string
  folders: Map<string, Folder>
  files: MapFile[]
}
interface Packed {
  r: number
  /** Everything inside, seen from the middle of this folder. */
  files: [string, Circle][]
  bubbles: Bubble[]
}

export const radiusOf = ({ lines, sizedBy = lines }: MapFile) =>
  4 + Math.min(26, Math.sqrt(sizedBy) * 0.62)

/** Files are circles inside the circles of their folders. */
export function packFiles(files: readonly MapFile[], start: string): Packing {
  const root: Folder = { path: start, label: '', folders: new Map(), files: [] }
  for (const file of files) {
    let at = root
    const folder = folderOf(file.path)
    const rest = start ? folder.slice(start.length + 1) : folder
    for (const step of rest.split('/').filter(Boolean)) {
      const path = at.path ? `${at.path}/${step}` : step
      const next = at.folders.get(step) ?? {
        path,
        label: step,
        folders: new Map<string, Folder>(),
        files: []
      }
      at.folders.set(step, next)
      at = next
    }
    at.files.push(file)
  }
  const { files: placed, bubbles } = packFolder(root, 0)
  return {
    files: new Map(placed),
    bubbles: bubbles
      .filter(({ depth }) => depth > 0)
      .sort((a, b) => a.depth - b.depth)
  }
}

function packFolder(folder: Folder, depth: number): Packed {
  while (folder.files.length === 0 && folder.folders.size === 1) {
    const [only] = folder.folders.values()
    folder = {
      ...only!,
      label: folder.label ? `${folder.label}/${only!.label}` : only!.label
    }
  }
  const items = [
    ...[...folder.folders.values()].map((inner) => {
      const packed = packFolder(inner, depth + 1)
      return { path: inner.path, r: packed.r + 5, packed, x: 0, y: 0 }
    }),
    ...folder.files.map((file) => ({
      path: file.path,
      r: radiusOf(file) + 2,
      packed: null,
      x: 0,
      y: 0
    }))
  ].sort((a, b) => b.r - a.r || (a.path < b.path ? -1 : 1))
  place(items)
  const around = enclose(items)
  const files: Packed['files'] = []
  const bubbles: Bubble[] = []
  let count = 0
  for (const item of items) {
    const x = item.x - around.x
    const y = item.y - around.y
    if (!item.packed) {
      count++
      files.push([item.path, { x, y, r: item.r - 2 }])
      continue
    }
    for (const [path, circle] of item.packed.files)
      files.push([path, { ...circle, x: circle.x + x, y: circle.y + y }])
    for (const bubble of item.packed.bubbles)
      bubbles.push({ ...bubble, x: bubble.x + x, y: bubble.y + y })
    count += item.packed.files.length
  }
  const r = around.r + 5
  bubbles.push({
    path: folder.path,
    label: nameFor(folder.label, depth),
    depth,
    files: count,
    x: 0,
    y: 0,
    r
  })
  return { r, files, bubbles }
}

/** `core/src` is just `core`, and a `src` inside another folder says nothing. */
function nameFor(label: string, depth: number): string {
  const steps = label.split('/')
  while (steps.length > 1 && GENERIC.test(steps.at(-1)!)) steps.pop()
  return depth > 1 && steps.every((step) => GENERIC.test(step))
    ? ''
    : steps.join('/')
}
const GENERIC = /^(src|lib|source|main|java|kotlin)$/

/**
 * Puts circles close together, the largest first. Each one goes to the spot
 * nearest to the middle where it touches two others.
 */
function place(circles: Circle[]): void {
  const placed: Circle[] = []
  let pairs: Pair[] = []
  const isFree = (x: number, y: number, r: number, other: Circle) =>
    Math.hypot(other.x - x, other.y - y) > other.r + r - 1e-6
  for (const circle of circles) {
    const { r } = circle
    if (placed.length === 1) circle.x = placed[0]!.r + r
    else if (placed.length > 1) {
      // Later circles are smaller, so a gap that is too wide stays too wide.
      pairs = pairs.filter(({ gap }) => gap <= 2 * r)
      let nearest = Infinity
      for (const pair of pairs)
        for (const side of [0, 1] as const) {
          const spot = touching(pair, r, side)
          if (!spot) continue
          const { x, y } = spot
          const distance = x * x + y * y
          if (distance >= nearest) continue
          // What was in the way for the last circle mostly still is.
          const known = pair.inTheWay[side]
          if (known && !isFree(x, y, r, known)) continue
          const other = placed.find((item) => !isFree(x, y, r, item))
          pair.inTheWay[side] = other
          if (other) continue
          nearest = distance
          circle.x = x
          circle.y = y
        }
      if (nearest === Infinity) {
        circle.x = enclose(placed).r + r
        circle.y = 0
      }
    }
    for (const other of placed) {
      const gap =
        Math.hypot(other.x - circle.x, other.y - circle.y) - other.r - r
      if (gap <= 2 * r)
        pairs.push({
          a: other,
          b: circle,
          gap,
          inTheWay: [undefined, undefined]
        })
    }
    placed.push(circle)
  }
}
interface Pair {
  a: Circle
  b: Circle
  gap: number
  /** A circle that covers the spot on each side. */
  inTheWay: [Circle | undefined, Circle | undefined]
}

/** The middle of a circle that touches both, on one side of them. */
function touching(
  { a, b }: Pair,
  r: number,
  side: 0 | 1
): { x: number; y: number } | null {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy)
  const toA = a.r + r
  const toB = b.r + r
  const along = (distance ** 2 + toA ** 2 - toB ** 2) / (2 * distance)
  const aside = toA ** 2 - along ** 2
  if (aside < 0) return null
  const height = (side === 0 ? -1 : 1) * Math.sqrt(aside)
  return {
    x: a.x + (dx * along - height * dy) / distance,
    y: a.y + (dy * along + height * dx) / distance
  }
}

/** A small circle around others: walk towards the farthest, ever slower. */
function enclose(circles: readonly Circle[]): Circle {
  if (circles.length === 0) return { x: 0, y: 0, r: 0 }
  let x = 0
  let y = 0
  const farthest = () => {
    let best = circles[0]!
    let most = -1
    for (const circle of circles) {
      const reach = Math.hypot(circle.x - x, circle.y - y) + circle.r
      if (reach > most) [best, most] = [circle, reach]
    }
    return { ...best, reach: most }
  }
  for (let step = 1; step <= 160; step++) {
    const far = farthest()
    const distance = Math.hypot(far.x - x, far.y - y)
    if (distance < 1e-6) break
    const move = far.reach / (step + 1) / distance
    x += (far.x - x) * Math.min(1, move)
    y += (far.y - y) * Math.min(1, move)
  }
  return { x, y, r: farthest().reach }
}

/**
 * The bends of a line that runs through the folders both files are in, so that
 * lines with a similar way run together.
 */
export function createRoutes({ files, bubbles }: Packing) {
  const byPath = new Map(bubbles.map((bubble) => [bubble.path, bubble]))
  const parents = (path: string) => {
    const all: Bubble[] = []
    for (let at = folderOf(path); ; at = folderOf(at)) {
      const bubble = byPath.get(at)
      if (bubble) all.push(bubble)
      if (at === '') return all
    }
  }
  return (source: string, target: string): { x: number; y: number }[] => {
    const from = files.get(source)!
    const to = files.get(target)!
    const up = parents(source)
    const down = parents(target)
    const shared = up.find((bubble) => down.includes(bubble))
    const inner = (list: Bubble[]) =>
      shared ? list.slice(0, list.indexOf(shared)) : list
    const [left, right] = [inner(up), inner(down)]
    // Inside one folder a slight bend is enough.
    if (left.length === 0 && right.length === 0) {
      const bend = 0.12
      return [
        {
          x: (from.x + to.x) / 2 - (to.y - from.y) * bend,
          y: (from.y + to.y) / 2 + (to.x - from.x) * bend
        }
      ]
    }
    const middle = shared ?? { x: 0, y: 0 }
    const points = [from, ...left, middle, ...right.reverse(), to]
    const last = points.length - 1
    // Pull the points towards a straight line, so that the way stays short.
    const pulled = points.map(({ x, y }, index) => {
      const share = index / last
      const strength = 0.72
      return {
        x: strength * x + (1 - strength) * (from.x + (to.x - from.x) * share),
        y: strength * y + (1 - strength) * (from.y + (to.y - from.y) * share)
      }
    })
    return smooth(pulled)
  }
}

/** Points on a B-spline that starts and ends at the first and last point. */
function smooth(
  points: { x: number; y: number }[]
): { x: number; y: number }[] {
  const all = [
    points[0]!,
    points[0]!,
    ...points,
    points.at(-1)!,
    points.at(-1)!
  ]
  const line: { x: number; y: number }[] = []
  const steps = 5
  for (let index = 0; index + 3 < all.length; index++)
    for (let step = 0; step < steps; step++) {
      if (index === 0 && step === 0) continue
      const t = step / steps
      const weights = [
        (1 - t) ** 3 / 6,
        (3 * t ** 3 - 6 * t ** 2 + 4) / 6,
        (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6,
        t ** 3 / 6
      ]
      const at = { x: 0, y: 0 }
      weights.forEach((weight, offset) => {
        at.x += weight * all[index + offset]!.x
        at.y += weight * all[index + offset]!.y
      })
      line.push(at)
    }
  return line
}
