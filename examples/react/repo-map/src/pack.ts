import { packCircles, type CirclePackItem } from '@graphspotlight/layouts'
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
  const items: CirclePackItem[] = []
  const folders = new Map<string, Folder>()
  const counts = new Map<string, number>()
  /** Lists what is inside a folder and returns the number of files. */
  const add = (folder: Folder, parentId: string | null): number => {
    // A folder that only holds one other folder is not worth a circle.
    while (folder.files.length === 0 && folder.folders.size === 1) {
      const [only] = folder.folders.values()
      folder = {
        ...only!,
        label: folder.label ? `${folder.label}/${only!.label}` : only!.label
      }
    }
    const id = `${folder.path}/`
    folders.set(id, folder)
    items.push({ id, parentId })
    for (const file of folder.files)
      items.push({ id: file.path, parentId: id, radius: radiusOf(file) })
    let count = folder.files.length
    for (const inner of folder.folders.values()) count += add(inner, id)
    counts.set(id, count)
    return count
  }
  add(root, null)

  const placed = new Map<string, Circle>()
  const bubbles: Bubble[] = []
  for (const { id, x, y, radius: r, depth } of packCircles(items, {
    nodeGap: 5,
    padding: 9
  })) {
    const folder = folders.get(String(id))
    if (!folder) placed.set(String(id), { x, y, r })
    else if (depth > 0)
      bubbles.push({
        path: folder.path,
        label: nameFor(folder.label, depth),
        depth,
        files: counts.get(String(id))!,
        x,
        y,
        r
      })
  }
  return { files: placed, bubbles }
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
