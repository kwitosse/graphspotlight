import type { GraphId } from '@graphspotlight/core'

/** The rules of the organic layout that name nodes. */
export interface LineRules {
  readonly rows?: readonly (readonly GraphId[])[]
  readonly columns?: readonly (readonly GraphId[])[]
  readonly leftToRight?: readonly (readonly GraphId[])[]
  readonly topToBottom?: readonly (readonly GraphId[])[]
}

/** Keeps rounding from turning the order of two lines around. */
const LEAST_GAP = 1e-3
const TOLERANCE = 1e-6

/**
 * The rules for one direction. Nodes that share a line move together, and some
 * lines have to stay a certain distance before others.
 */
export interface Axis {
  /** The line of each node. A node without a rule has a line of its own. */
  readonly lineOf: Uint32Array
  readonly at: Float64Array
  /** Every line comes after those that have to be before it. */
  order: Uint32Array
  /** The lines that have to come after each line, and how far. */
  readonly after: Map<number, number>[]
}

/** Copies the rules and rejects those that contradict each other. */
export function normalizeLineRules(rules: LineRules): Required<LineRules> {
  const lists = (name: keyof LineRules) => {
    const value: unknown = rules[name] ?? []
    if (!Array.isArray(value) || !value.every(Array.isArray))
      throw new TypeError(
        `Organic layout ${name} must be a list of lists of node IDs.`
      )
    return Object.freeze(
      (value as GraphId[][]).map((ids) => Object.freeze([...ids]))
    )
  }
  const copy = {
    rows: lists('rows'),
    columns: lists('columns'),
    leftToRight: lists('leftToRight'),
    topToBottom: lists('topToBottom')
  }
  const names = [...new Set(Object.values(copy).flat(2).map(String))]
  const numbers = new Map(names.map((name, index) => [name, index]))
  const numbered = (list: readonly (readonly GraphId[])[]) =>
    list.map((ids) => ids.map((id) => numbers.get(String(id))!))
  const across = createAxis(
    names.length,
    numbered(copy.columns),
    numbered(copy.leftToRight)
  )
  const down = createAxis(
    names.length,
    numbered(copy.rows),
    numbered(copy.topToBottom)
  )
  for (const [{ circle, lineOf }, before, beside] of [
    [across, 'left of', 'in a column with'],
    [down, 'above', 'in a row with']
  ] as const) {
    if (!circle) continue
    const lines = circle.map((line) =>
      names
        .filter((_, node) => lineOf[node] === line)
        .slice(0, 3)
        .map((name) => JSON.stringify(name))
        .join(` ${beside} `)
    )
    throw new Error(
      `Organic layout rules contradict each other: ${[...lines, lines[0]].join(` ${before} `)}.`
    )
  }
  const places = new Map<string, string>()
  for (const [node, name] of names.entries()) {
    const place = `${across.lineOf[node]} ${down.lineOf[node]}`
    const other = places.get(place)
    if (other !== undefined)
      throw new Error(
        `Organic layout rules put ${JSON.stringify(other)} and ${JSON.stringify(name)} into the same row and the same column.`
      )
    places.set(place, name)
  }
  return Object.freeze(copy)
}

/** Joins lists that share a node, and sorts the lines that they form. */
export function createAxis(
  count: number,
  lines: readonly (readonly number[])[],
  sequences: readonly (readonly number[])[]
): Axis & {
  /** Lines that would have to come before themselves. */
  readonly circle?: readonly number[]
} {
  const lineOf = new Uint32Array(count).map((_, node) => node)
  const top = (node: number): number => {
    while (lineOf[node] !== node) node = lineOf[node] = lineOf[lineOf[node]!]!
    return node
  }
  for (const [first, ...others] of lines)
    for (const node of others) lineOf[top(node)] = top(first!)
  for (let node = 0; node < count; node++) lineOf[node] = top(node)

  const after = Array.from(lineOf, () => new Map<number, number>())
  const waiting = new Uint32Array(count)
  for (const nodes of sequences)
    for (let index = 1; index < nodes.length; index++) {
      const from = lineOf[nodes[index - 1]!]!
      const to = lineOf[nodes[index]!]!
      if (after[from]!.has(to)) continue
      after[from]!.set(to, LEAST_GAP)
      waiting[to]!++
    }
  const order: number[] = []
  for (let line = 0; line < count; line++)
    if (waiting[line] === 0) order.push(line)
  for (const line of order)
    for (const other of after[line]!.keys())
      if (--waiting[other]! === 0) order.push(other)
  const axis = {
    lineOf,
    at: new Float64Array(count),
    order: Uint32Array.from(order),
    after
  }
  if (order.length === count) return axis
  // Every line left waits for another one, so the way back ends in a circle.
  const before = new Map<number, number>()
  for (let line = 0; line < count; line++)
    if (waiting[line]! > 0)
      for (const other of after[line]!.keys()) before.set(other, line)
  const path: number[] = []
  let line = waiting.findIndex((left) => left > 0)
  while (!path.includes(line)) {
    path.push(line)
    line = before.get(line)!
  }
  return { ...axis, circle: path.slice(path.indexOf(line)).reverse() }
}

/** Notes that `first` needs `space` before `second`, from middle to middle. */
export function keepBefore(
  { lineOf, after }: Axis,
  first: number,
  second: number,
  space: number
): void {
  const followers = after[lineOf[first]!]!
  const line = lineOf[second]!
  followers.set(line, Math.max(followers.get(line) ?? LEAST_GAP, space))
}

/**
 * Moves nodes onto their lines and lines into their order. Pushing everything
 * back and pushing everything forward both keep the rules, and so does the
 * middle between the two. It moves both sides by the same amount.
 */
export function applyAxis(
  { lineOf, at, order, after }: Axis,
  values: Float64Array,
  /** Takes the given distances times this, but at least the last number. */
  scale = 1,
  least = 0
): void {
  const room = (space: number) => Math.max(space * scale, least)
  const members = new Uint32Array(at.length)
  at.fill(0)
  values.forEach((value, node) => {
    at[lineOf[node]!]! += value
    members[lineOf[node]!]!++
  })
  for (let line = 0; line < at.length; line++) at[line]! /= members[line] || 1
  const back = at.slice()
  for (const line of order)
    for (const [other, space] of after[line]!)
      at[other] = Math.max(at[other]!, at[line]! + room(space))
  for (let index = order.length - 1; index >= 0; index--) {
    const line = order[index]!
    for (const [other, space] of after[line]!)
      back[line] = Math.min(back[line]!, back[other]! - room(space))
  }
  for (let line = 0; line < at.length; line++)
    at[line] = (at[line]! + back[line]!) / 2
  for (let node = 0; node < values.length; node++)
    values[node] = at[lineOf[node]!]!
}

/**
 * Moves boxes apart until none overlap and keeps all rules. Each pair that meets
 * gets a rule of its own, which never contradicts the others: it follows the
 * order in which the lines are now. No pair meets twice, so this always ends.
 */
export function* separateByRules(
  across: Axis,
  down: Axis,
  { x, y, width, height }: Record<'x' | 'y' | 'width' | 'height', Float64Array>,
  space: number
): Generator<void, void> {
  const sorted = Array.from(x, (_, node) => node)
  let widest = 0
  for (const value of width) widest = Math.max(widest, value + space)
  for (;;) {
    applyAxis(across, x)
    applyAxis(down, y)
    for (const { order, at } of [across, down])
      order.sort((a, b) => at[a]! - at[b]! || a - b)
    sorted.sort((a, b) => x[a]! - x[b]! || a - b)
    let overlaps = 0
    for (const [index, a] of sorted.entries())
      for (let next = index + 1; next < sorted.length; next++) {
        const b = sorted[next]!
        const dx = x[b]! - x[a]!
        if (dx >= widest) break
        const roomX = (width[a]! + width[b]!) / 2 + space
        const roomY = (height[a]! + height[b]!) / 2 + space
        const dy = Math.abs(y[b]! - y[a]!)
        if (roomX - dx <= TOLERANCE || roomY - dy <= TOLERANCE) continue
        overlaps++
        const besides =
          down.lineOf[a] === down.lineOf[b] ||
          (across.lineOf[a] !== across.lineOf[b] && roomX - dx < roomY - dy)
        const axis = besides ? across : down
        const [first, second] = isBefore(axis, a, b) ? [a, b] : [b, a]
        keepBefore(axis, first, second, besides ? roomX : roomY)
      }
    if (overlaps === 0) return
    yield
  }
}

function isBefore({ lineOf, at }: Axis, a: number, b: number): boolean {
  const first = lineOf[a]!
  const second = lineOf[b]!
  return (
    at[first]! < at[second]! || (at[first] === at[second] && first < second)
  )
}
