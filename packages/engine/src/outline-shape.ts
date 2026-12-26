import type { Point } from '@graphspotlight/core'
import {
  traceContours,
  type ContourGrid
} from '@graphspotlight/renderer/internal'

/** The box of a node, by its middle and half its size. */
export interface OutlineBox extends Point {
  readonly halfWidth: number
  readonly halfHeight: number
}

/** More samples would cost more time than a drag leaves. */
const MAX_SAMPLES = 250_000
const MAX_DETOURS = 5

/**
 * Closed lines around the members. Bridges connect members that are apart. The
 * line bends around the other nodes, and so do the bridges where there is room.
 */
export function outlineRings(
  members: readonly OutlineBox[],
  others: readonly OutlineBox[],
  padding: number
): (readonly [number, number])[][] {
  if (members.length === 0) return []
  /** Half the width of a bridge. */
  const bridge = padding * 0.6
  const gap = padding * 0.35
  const paths = connect(members, others, bridge + gap)
  const reach = padding * 2
  const grid = createGrid(members, paths, reach + padding, padding / 3)
  const { values, step } = grid
  // Until the end, a value is the distance to the line, negative inside.
  values.fill(Infinity)
  /** Distance to the members alone, for the part that nothing may cut off. */
  const core = new Float32Array(values.length).fill(Infinity)
  const bridges = new Float32Array(values.length).fill(Infinity)
  const thin = Math.max(gap, step)
  for (const box of members)
    visit(grid, box, box, box, reach, (index, x, y) => {
      const distance = boxDistance(box, x, y)
      values[index] = smoothMin(values[index]!, distance - padding, padding)
      core[index] = Math.min(core[index]!, distance - thin)
    })
  for (const path of paths)
    for (let index = 1; index < path.length; index++) {
      const from = path[index - 1]!
      const to = path[index]!
      visit(grid, from, to, NO_SIZE, reach, (index, x, y) => {
        const distance = segmentDistance(from, to, x, y)
        bridges[index] = Math.min(bridges[index]!, distance - bridge)
        core[index] = Math.min(core[index]!, distance - thin)
      })
    }
  // Rounds the corners where a bridge meets a member.
  bridges.forEach((distance, index) => {
    if (distance < Infinity)
      values[index] = smoothMin(values[index]!, distance, padding)
  })
  for (const box of others)
    visit(grid, box, box, box, gap, (index, x, y) => {
      values[index] = Math.max(values[index]!, gap - boxDistance(box, x, y))
    })
  values.forEach((value, index) => {
    // Samples far away only need to be outside.
    values[index] = -Math.min(value, core[index]!, reach)
  })
  return traceContours(grid, 0)
}

const NO_SIZE = { halfWidth: 0, halfHeight: 0 }

function createGrid(
  members: readonly OutlineBox[],
  paths: readonly (readonly Point[])[],
  room: number,
  wantedStep: number
): ContourGrid {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  const cover = ({ x, y }: Point, { halfWidth, halfHeight } = NO_SIZE) => {
    left = Math.min(left, x - halfWidth)
    right = Math.max(right, x + halfWidth)
    top = Math.min(top, y - halfHeight)
    bottom = Math.max(bottom, y + halfHeight)
  }
  for (const member of members) cover(member, member)
  for (const path of paths) for (const point of path) cover(point)
  const width = right - left + 2 * room
  const height = bottom - top + 2 * room
  const step = Math.max(wantedStep, Math.sqrt((width * height) / MAX_SAMPLES))
  const columns = Math.ceil(width / step) + 1
  const rows = Math.ceil(height / step) + 1
  return {
    values: new Float32Array(columns * rows),
    columns,
    rows,
    left: left - room,
    top: top - room,
    step
  }
}

/** Calls back for every sample near the area between two boxes. */
function visit(
  { columns, rows, left, top, step }: ContourGrid,
  from: Point,
  to: Point,
  { halfWidth, halfHeight }: Omit<OutlineBox, 'x' | 'y'>,
  reach: number,
  callback: (index: number, x: number, y: number) => void
): void {
  const range = (a: number, b: number, half: number, start: number) => [
    Math.ceil((Math.min(a, b) - half - reach - start) / step),
    Math.floor((Math.max(a, b) + half + reach - start) / step)
  ]
  const [firstColumn, lastColumn] = range(from.x, to.x, halfWidth, left)
  const [firstRow, lastRow] = range(from.y, to.y, halfHeight, top)
  for (
    let row = Math.max(0, firstRow!);
    row <= Math.min(rows - 1, lastRow!);
    row++
  )
    for (
      let column = Math.max(0, firstColumn!);
      column <= Math.min(columns - 1, lastColumn!);
      column++
    )
      callback(row * columns + column, left + column * step, top + row * step)
}

/** The smaller value, with a rounded corner where both are close. */
function smoothMin(a: number, b: number, range: number): number {
  if (a === Infinity || b === Infinity) return Math.min(a, b)
  const near = Math.max(0, range - Math.abs(a - b)) / range
  return Math.min(a, b) - (near * near * range) / 4
}

function boxDistance(box: OutlineBox, x: number, y: number): number {
  const dx = Math.abs(x - box.x) - box.halfWidth
  const dy = Math.abs(y - box.y) - box.halfHeight
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)
  )
}

function segmentDistance(a: Point, b: Point, x: number, y: number): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const part =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length))
  return Math.hypot(x - a.x - part * dx, y - a.y - part * dy)
}

/** The shortest set of bridges that connects all members. */
function connect(
  members: readonly OutlineBox[],
  others: readonly OutlineBox[],
  clearance: number
): (readonly Point[])[] {
  const paths: (readonly Point[])[] = []
  const open = new Map(
    members
      .slice(1)
      .map((member) => [
        member,
        { from: members[0]!, distance: distanceOf(members[0]!, member) }
      ])
  )
  while (open.size > 0) {
    let nearest: OutlineBox | undefined
    let shortest = Infinity
    for (const [member, { distance }] of open)
      if (nearest === undefined || distance < shortest) {
        nearest = member
        shortest = distance
      }
    paths.push(
      detour(open.get(nearest!)!.from, nearest!, others, clearance, MAX_DETOURS)
    )
    open.delete(nearest!)
    for (const [member, link] of open) {
      const distance = distanceOf(nearest!, member)
      if (distance < link.distance)
        open.set(member, { from: nearest!, distance })
    }
  }
  return paths
}

const distanceOf = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** The way from a to b past the corners of nodes that are in between. */
function detour(
  a: Point,
  b: Point,
  others: readonly OutlineBox[],
  clearance: number,
  remaining: number
): readonly Point[] {
  // Nodes that touch an end cannot be avoided.
  const obstacle = others.find(
    (box) =>
      boxDistance(box, a.x, a.y) >= clearance &&
      boxDistance(box, b.x, b.y) >= clearance &&
      crosses(a, b, box, clearance)
  )
  if (obstacle === undefined || remaining === 0) return [a, b]
  const corners = [-1, 1]
    .flatMap((horizontal) =>
      [-1, 1].map((vertical) => ({
        x: obstacle.x + horizontal * (obstacle.halfWidth + clearance * 1.01),
        y: obstacle.y + vertical * (obstacle.halfHeight + clearance * 1.01)
      }))
    )
    .filter(
      (corner) =>
        // An end of the line is a corner already when it passes the same node.
        Math.min(distanceOf(corner, a), distanceOf(corner, b)) > 1e-6 &&
        others.every((box) => boxDistance(box, corner.x, corner.y) >= clearance)
    )
    .sort(
      (first, second) =>
        distanceOf(a, first) +
        distanceOf(first, b) -
        distanceOf(a, second) -
        distanceOf(second, b)
    )
  const corner = corners[0]
  if (!corner) return [a, b]
  const [, ...rest] = detour(corner, b, others, clearance, remaining - 1)
  return [...detour(a, corner, others, clearance, remaining - 1), ...rest]
}

/** Whether a line passes through a box that is larger by the clearance. */
function crosses(
  a: Point,
  b: Point,
  box: OutlineBox,
  clearance: number
): boolean {
  let enter = 0
  let leave = 1
  for (const [from, to, middle, half] of [
    [a.x, b.x, box.x, box.halfWidth + clearance],
    [a.y, b.y, box.y, box.halfHeight + clearance]
  ] as const) {
    const delta = to - from
    if (delta === 0) {
      if (Math.abs(from - middle) >= half) return false
      continue
    }
    const first = (middle - half - from) / delta
    const second = (middle + half - from) / delta
    enter = Math.max(enter, Math.min(first, second))
    leave = Math.min(leave, Math.max(first, second))
  }
  return enter < leave
}
