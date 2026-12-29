import type { GraphSvgPathCommand } from './svg-primitives.js'

export type BuiltInNodeIcon = 'server' | 'document' | 'image'
type Points = readonly (readonly [number, number])[]

/** Lines on a 32-unit grid around the origin, the same in Canvas and SVG. */
export const ICON_LINES: Readonly<Record<BuiltInNodeIcon, readonly Points[]>> =
  {
    server: [
      [
        [-8, -7],
        [8, -7],
        [8, -1.5],
        [-8, -1.5],
        [-8, -7]
      ],
      [
        [-8, 1.5],
        [8, 1.5],
        [8, 7],
        [-8, 7],
        [-8, 1.5]
      ],
      [
        [-5, -4.25],
        [-4, -4.25]
      ],
      [
        [-5, 4.25],
        [-4, 4.25]
      ]
    ],
    document: [
      [
        [-6, -8],
        [2, -8],
        [6, -4],
        [6, 8],
        [-6, 8],
        [-6, -8]
      ],
      [
        [2, -8],
        [2, -4],
        [6, -4]
      ],
      [
        [-3, 0],
        [3, 0]
      ],
      [
        [-3, 4],
        [1, 4]
      ]
    ],
    image: [
      [
        [-8, -7],
        [8, -7],
        [8, 7],
        [-8, 7],
        [-8, -7]
      ],
      [
        [-8, 4],
        [-3, -1],
        [1, 3],
        [4, 0],
        [8, 4]
      ],
      [
        [3, -4],
        [3.5, -4]
      ]
    ]
  }

/** Icons are drawn on a 24-unit grid with its origin at the top left. */
export const ICON_GRID = 24
const MAX_PATH_LENGTH = 20_000

export type ResolvedNodeIcon =
  | { readonly kind: 'lines'; readonly lines: readonly Points[] }
  | {
      readonly kind: 'path'
      readonly data: string
      readonly commands: readonly GraphSvgPathCommand[]
    }

const resolved = new Map<string, ResolvedNodeIcon | null>()

/** A built-in icon or SVG path data. Null if it is neither. */
export function resolveNodeIcon(icon: string): ResolvedNodeIcon | null {
  let result = resolved.get(icon)
  if (result !== undefined) return result
  if (Object.hasOwn(ICON_LINES, icon))
    result = { kind: 'lines', lines: ICON_LINES[icon as BuiltInNodeIcon] }
  else {
    const commands = parseSvgPath(icon)
    result = commands && { kind: 'path', data: icon.trim(), commands }
  }
  if (resolved.size >= 1024) resolved.clear()
  resolved.set(icon, result)
  return result
}

const ARGUMENTS: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0
}

/** Parse SVG path data into absolute commands. Null if it is not valid. */
export function parseSvgPath(
  data: string
): readonly GraphSvgPathCommand[] | null {
  if (data.length > MAX_PATH_LENGTH || !/^\s*m/i.test(data)) return null
  const commands: GraphSvgPathCommand[] = []
  const space = /[\s,]*/y
  const letter = /[a-z]/iy
  const number = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy
  const flag = /[01]/y
  let at = 0
  const read = (pattern: RegExp): string | null => {
    space.lastIndex = at
    space.exec(data)
    pattern.lastIndex = space.lastIndex
    const match = pattern.exec(data)
    if (match) at = pattern.lastIndex
    return match && match[0]
  }
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0
  // Control point that a following S or T mirrors.
  let mirrorX = 0,
    mirrorY = 0,
    mirrors = ''
  let current = ''
  for (;;) {
    const next = read(letter)
    if (next) current = next
    else if (/^[\s,]*$/.test(data.slice(at))) return commands
    // More numbers repeat the last command.
    else if (current === '' || current.toUpperCase() === 'Z') return null
    else if (current === 'M') current = 'L'
    else if (current === 'm') current = 'l'
    const type = current.toUpperCase()
    const count = ARGUMENTS[type]
    if (count === undefined) return null
    const relative = current !== type
    const values: number[] = []
    for (let index = 0; index < count; index++) {
      const value = read(
        type === 'A' && (index === 3 || index === 4) ? flag : number
      )
      if (value === null || !Number.isFinite(Number(value))) return null
      values.push(Number(value))
    }
    const dx = relative ? x : 0,
      dy = relative ? y : 0
    if (type === 'H') x = values[0] + dx
    else if (type === 'V') y = values[0] + dy
    else if (type === 'Z') {
      x = startX
      y = startY
    }
    if (type === 'H' || type === 'V') commands.push(['L', x, y])
    else if (type === 'Z') commands.push(['Z'])
    else if (type === 'A') {
      x = values[5] + dx
      y = values[6] + dy
      commands.push([
        'A',
        Math.abs(values[0]),
        Math.abs(values[1]),
        values[2],
        values[3] as 0 | 1,
        values[4] as 0 | 1,
        x,
        y
      ])
    } else {
      for (let index = 0; index < count; index += 2) {
        values[index] += dx
        values[index + 1] += dy
      }
      const family = type === 'S' ? 'C' : type === 'T' ? 'Q' : type
      if (type === 'S' || type === 'T')
        values.unshift(
          mirrors === family ? 2 * x - mirrorX : x,
          mirrors === family ? 2 * y - mirrorY : y
        )
      x = values[values.length - 2]
      y = values[values.length - 1]
      if (family === 'M') {
        startX = x
        startY = y
      }
      if (family === 'C' || family === 'Q') {
        mirrorX = values[values.length - 4]
        mirrorY = values[values.length - 3]
      }
      mirrors = family
      commands.push([family, ...values] as unknown as GraphSvgPathCommand)
      continue
    }
    mirrors = ''
  }
}

/**
 * How far an icon reaches from its center, where 1 is the edge of its grid.
 * Paths can leave the grid. An estimate, but never too small.
 */
export function iconReach(icon: string): number {
  const shape = resolveNodeIcon(icon)
  let reach = 1
  if (shape?.kind !== 'path') return reach
  const half = ICON_GRID / 2
  let x = 0,
    y = 0
  const include = (atX: number, atY: number, around = 0) => {
    const far = Math.max(Math.abs(atX - half), Math.abs(atY - half)) + around
    reach = Math.max(reach, far / half)
  }
  for (const command of shape.commands) {
    if (command[0] === 'Z') continue
    const numbers = command.slice(1) as number[]
    const [endX, endY] = numbers.slice(-2)
    if (command[0] === 'A') {
      const chord = Math.hypot(endX - x, endY - y)
      // A small arc stays near its chord, a large one within its diameter.
      const around = command[4]
        ? Math.max(chord, 2 * Math.max(command[1], command[2]))
        : chord / 2
      include(endX, endY, command[4] ? around : 0)
      if (!command[4]) include((x + endX) / 2, (y + endY) / 2, around)
    } else
      for (let index = 0; index < numbers.length; index += 2)
        include(numbers[index], numbers[index + 1])
    x = endX
    y = endY
  }
  return reach
}
