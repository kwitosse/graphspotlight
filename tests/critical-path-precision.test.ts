import { expect, it } from 'vitest'
import { analyzeCriticalPath } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

type Link = readonly [source: number, target: number]

const bits = new DataView(new ArrayBuffer(8))
const fractionMask = (1n << 52n) - 1n

// Count exact binary64 values in units of the smallest positive subnormal.
function units(value: number): bigint {
  bits.setFloat64(0, value)
  const encoded = bits.getBigUint64(0)
  const exponent = (encoded >> 52n) & 2047n
  const fraction = encoded & fractionMask
  return exponent === 0n
    ? fraction
    : ((1n << 52n) | fraction) << (exponent - 1n)
}

function roundUnits(value: bigint, downward = false): number {
  const shift = BigInt(Math.max(0, value.toString(2).length - 53))
  let leading = value >> shift
  const remainder = value - (leading << shift)
  const step = 1n << shift
  if (
    !downward &&
    (2n * remainder > step || (2n * remainder === step && leading % 2n === 1n))
  )
    leading += 1n
  return Number(leading) * 2 ** (Number(shift) - 1074)
}

function finishAt(start: number, duration: number): number {
  return roundUnits(units(start) + units(duration))
}

// Enumerate all prefixes and suffixes of these small DAGs instead of using
// the production topological passes. BigInt supplies exact rounding brackets.
function referenceSchedule(
  durations: readonly number[],
  links: readonly Link[]
) {
  function prefixes(node: number): number[] {
    const parents = links.filter(([, target]) => target === node)
    return parents.length
      ? parents.flatMap(([parent]) =>
          prefixes(parent).map((start) => finishAt(start, durations[parent]))
        )
      : [0]
  }

  function suffixes(node: number): number[][] {
    const children = links.filter(([source]) => source === node)
    return children.length
      ? children.flatMap(([, child]) =>
          suffixes(child).map((path) => [node, ...path])
        )
      : [[node]]
  }

  const earliestStarts = durations.map((_, node) => Math.max(...prefixes(node)))
  const earliestFinishes = durations.map((duration, node) =>
    finishAt(earliestStarts[node], duration)
  )
  const totalDuration = Math.max(...earliestFinishes)
  const pathsToEnd = durations.map((_, node) => suffixes(node))
  const latestStarts = pathsToEnd.map((paths) =>
    Math.min(
      ...paths.map((path) =>
        path.reduceRight((finishLimit, step) => {
          const earliestStart = earliestStarts[step]
          if (finishLimit === earliestFinishes[step]) return earliestStart
          const duration = durations[step]
          const exact = units(finishLimit) - units(duration)
          const nearest = roundUnits(exact)
          const feasible =
            finishAt(nearest, duration) <= finishLimit
              ? nearest
              : roundUnits(exact, true)
          return Math.max(earliestStart, feasible)
        }, totalDuration)
      )
    )
  )
  const critical = pathsToEnd.map((paths) =>
    paths.some(
      (path) =>
        earliestFinishes[path.at(-1)!] === totalDuration &&
        path
          .slice(1)
          .every(
            (target, step) =>
              earliestFinishes[path[step]] === earliestStarts[target]
          )
    )
  )
  return {
    totalDuration,
    earliestStarts,
    earliestFinishes,
    latestStarts,
    critical
  }
}

function checkSchedule(durations: readonly number[], links: readonly Link[]) {
  const nodes = durations
    .map((hours, id) => ({ id, data: { hours } }))
    .reverse()
  const edges = links
    .map(([source, target], id) => ({ id, source, target, directed: true }))
    .reverse()
  const snapshot = createGraphStore({ nodes, edges }).snapshot()
  const result = analyzeCriticalPath(snapshot, {
    duration: ({ data }) => data!.hours
  })
  if (result.status !== 'complete') throw new Error('Expected a schedule')
  const oracle = referenceSchedule(durations, links)
  const expected = nodes.map(({ id }) => ({
    nodeId: id,
    duration: durations[id],
    earliestStart: oracle.earliestStarts[id],
    earliestFinish: oracle.earliestFinishes[id],
    latestStart: oracle.latestStarts[id],
    latestFinish: finishAt(oracle.latestStarts[id], durations[id]),
    slack: roundUnits(
      units(oracle.latestStarts[id]) - units(oracle.earliestStarts[id])
    )
  }))
  expect(result.totalDuration).toBe(oracle.totalDuration)
  expect(result.timings).toEqual(expected)
  expect(result.criticalNodeIds).toEqual(
    nodes.filter(({ id }) => oracle.critical[id]).map(({ id }) => id)
  )
  const timing = new Map(result.timings.map((row) => [row.nodeId, row]))
  const criticalEdges = []
  for (const { id, source, target } of edges) {
    const from = timing.get(source)!
    const to = timing.get(target)!
    expect(from.earliestFinish).toBeLessThanOrEqual(to.earliestStart)
    expect(from.latestFinish).toBeLessThanOrEqual(to.latestStart)
    if (from.earliestFinish === to.earliestStart && oracle.critical[target])
      criticalEdges.push(id)
  }
  expect(result.criticalEdgeIds).toEqual(criticalEdges)
}

it('agrees exactly with a seeded path oracle across integer, decimal and mixed-scale DAGs', () => {
  const palettes = [
    [0, 1, 2, 2 ** 46, 2 ** 48],
    [0, 0.04, 0.1, 0.11, 0.2, 0.4, 1.1],
    [Number.MIN_VALUE, 2 ** -1010, 1e-200, 0.04, 0.11, 1e3, 1e20],
    [1e-300, 0.2, 1, 1e100, 1e300]
  ]
  let state = 213
  const sample = (count: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return (state >>> 16) % count
  }
  for (const palette of palettes) {
    for (let iteration = 0; iteration < 48; iteration += 1) {
      const durations = Array.from(
        { length: 7 },
        () => palette[sample(palette.length)]
      )
      const links: Link[] = []
      for (let source = 0; source < durations.length; source += 1)
        for (let target = source + 1; target < durations.length; target += 1)
          if (sample(3) === 0) links.push([source, target])
      checkSchedule(durations, links)
    }
  }
  checkSchedule(
    [Number.MAX_SAFE_INTEGER - 5, 4, 4, 1, 1],
    [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3]
    ]
  )
  // These decimal paths differ by one representable step and must not tie.
  checkSchedule(
    [0.1, 0.2, 0.3, 0],
    [
      [0, 1],
      [1, 3],
      [2, 3]
    ]
  )
})
