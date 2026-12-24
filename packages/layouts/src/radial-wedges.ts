const TAU = Math.PI * 2
/** Wedges depend on ring radii and the other way round. A few rounds settle it. */
const ROUNDS = 8
/** Halvings when a ring is moved out just far enough. */
const HALVINGS = 32
/** Bounds the search for the ring distances that give the smallest picture. */
const SCALED_RINGS = 6
const SCALE_STEP = 1.6
const MAX_ATTEMPTS = 64
const MAX_VISITS = 100_000
const MAX_RADIUS = 1_000_000_000

export interface WedgeOptions {
  readonly root: string
  readonly children: ReadonlyMap<string, readonly string[]>
  /** Radius of the circle around a node with its padding. */
  readonly body: (key: string) => number
  readonly nodeGap: number
  readonly ringGap: number
}

export interface WedgePlacement {
  /** Nodes by distance from the root, each ring in the order of its angles. */
  readonly rings: readonly (readonly string[])[]
  readonly radii: readonly number[]
  /** Angle of every node except the root. The first child of the root is at 0. */
  readonly angles: ReadonlyMap<string, number>
}

/**
 * Gives every subtree its own wedge of the circle, as wide as its nodes need.
 *
 * No two tree edges cross: an edge stays inside the wedge of its parent, because
 * both ends are in it, and between the rings of its two ends, because `reach`
 * limits how far a child may be from the direction of its parent.
 */
export function placeWedges(options: WedgeOptions): WedgePlacement {
  const { children, body } = options
  const rings: string[][] = [[options.root]]
  for (;;) {
    const next = rings[rings.length - 1].flatMap((key) => children.get(key)!)
    if (next.length === 0) break
    rings.push(next)
  }
  let widest = body(options.root)
  // The distance that two neighboring rings need for their nodes.
  const steps = rings.map((ring, index) => {
    const before = widest
    widest = ring.reduce((largest, key) => Math.max(largest, body(key)), 0)
    return index === 0 ? 0 : before + widest + options.ringGap
  })
  const settle = (scales: readonly number[]): WedgePlacement => {
    const scaled = steps.map((step, index) => step * (scales[index] ?? 1))
    let distance = 0
    let radii = scaled.map((step) => (distance += step))
    let best: WedgePlacement | undefined
    for (let round = 0; round < ROUNDS; round++) {
      const placed = placeRound(options, rings, scaled, radii)
      if (!best || placed.radii.at(-1)! < best.radii.at(-1)!) best = placed
      radii = [...placed.radii]
    }
    return best!
  }

  // Inner rings that are too small squeeze everything behind them. Moving one of
  // them out often makes the whole picture smaller, so try that ring by ring.
  let best = settle([])
  const scales = rings.map(() => 1)
  const last = Math.min(rings.length - 1, SCALED_RINGS)
  let attempts = Math.min(MAX_ATTEMPTS, Math.floor(MAX_VISITS / children.size))
  for (let improved = true; improved;) {
    improved = false
    for (let level = 1; level <= last && attempts > 0; level++, attempts--) {
      const before = scales[level]
      scales[level] = before * SCALE_STEP
      const placed = settle(scales)
      if (placed.radii.at(-1)! < 0.995 * best.radii.at(-1)!) {
        best = placed
        improved = true
      } else scales[level] = before
    }
  }
  return best
}

function placeRound(
  { root, children, body, nodeGap }: WedgeOptions,
  rings: readonly (readonly string[])[],
  steps: readonly number[],
  estimate: readonly number[]
): WedgePlacement {
  const room = (key: string) => body(key) + nodeGap / 2
  // The angle that a subtree needs, from its widest ring.
  const needs = new Map<string, number>()
  const needOf = (keys: readonly string[]) =>
    keys.reduce((sum, key) => sum + needs.get(key)!, 0)
  for (let level = rings.length - 1; level > 0; level--)
    for (const key of rings[level])
      needs.set(
        key,
        Math.max(
          2 * Math.asin(Math.min(1, room(key) / estimate[level])),
          needOf(children.get(key)!),
          Number.EPSILON
        )
      )
  needs.set(root, needOf(children.get(root)!))

  const radii = [0]
  const angles = new Map<string, number>()
  const wedges = new Map([[root, TAU]])
  for (let level = 1; level < rings.length; level++) {
    const inner = radii[level - 1]
    let radius = inner + steps[level]
    const families: Family[] = []
    for (const key of rings[level - 1]) {
      const own = children.get(key)!
      if (own.length === 0) continue
      const total = needOf(own)
      families.push({
        parent: key,
        keys: own,
        shares: own.map((child) => needs.get(child)! / total),
        // Spare room of the parent is shared out, but only to those who need it.
        angle: (wedges.get(key)! * total) / needs.get(key)!
      })
    }
    for (const family of families) {
      const fits = (at: number) => {
        const angle = reach(family, inner, at)
        return (
          family.keys.every(
            (key, index) =>
              at *
                Math.sin(Math.min(Math.PI, angle * family.shares[index]) / 2) >=
              room(key)
          ) && edgesClear(family, inner, at, angle, body)
        )
      }
      if (fits(radius)) continue
      let low = radius
      let high = radius * 2
      while (!fits(high)) {
        low = high
        high *= 2
        if (high > MAX_RADIUS)
          throw new RangeError(
            'Radial ring radius exceeds representable geometry.'
          )
      }
      for (let step = 0; step < HALVINGS; step++) {
        const middle = (low + high) / 2
        if (fits(middle)) high = middle
        else low = middle
      }
      radius = high
    }
    radii.push(radius)
    for (const family of families) {
      const angle = reach(family, inner, radius)
      let from = (angles.get(family.parent) ?? 0) - angle / 2
      family.keys.forEach((key, index) => {
        const wedge = angle * family.shares[index]
        wedges.set(key, wedge)
        angles.set(key, from + wedge / 2)
        from += wedge
      })
    }
  }
  const first = angles.get(children.get(root)![0]) ?? 0
  for (const [key, angle] of angles) angles.set(key, angle - first)
  return { rings, radii, angles }
}

interface Family {
  readonly parent: string
  readonly keys: readonly string[]
  /** The part of the common wedge that each child gets. */
  readonly shares: readonly number[]
  /** The common wedge of all children, unless `reach` makes it smaller. */
  readonly angle: number
}

/** The wedge that the children can use without an edge dipping below `inner`. */
function reach({ shares, angle }: Family, inner: number, at: number): number {
  if (inner === 0 || shares.length === 1) return angle
  const outermost = 1 - Math.min(shares[0], shares[shares.length - 1])
  return Math.min(angle, (2 * Math.acos(inner / at)) / outermost)
}

/** Whether no edge to a child passes behind the sibling next to it. */
function edgesClear(
  { keys, shares }: Family,
  inner: number,
  at: number,
  angle: number,
  body: (key: string) => number
): boolean {
  if (inner === 0) return true
  let from = -angle / 2
  const points = shares.map((share) => {
    const center = from + (angle * share) / 2
    from += angle * share
    return { x: at * Math.cos(center) - inner, y: at * Math.sin(center) }
  })
  return points.every((end, index) => {
    const next = index + (end.y < 0 ? 1 : -1)
    const sibling = points[next]
    if (!sibling || Math.abs(sibling.y) >= Math.abs(end.y)) return true
    return (
      Math.abs(end.x * sibling.y - end.y * sibling.x) >=
      body(keys[next]) * Math.hypot(end.x, end.y)
    )
  })
}
