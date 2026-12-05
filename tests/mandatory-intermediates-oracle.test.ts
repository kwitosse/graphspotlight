import { expect, it } from 'vitest'
import { analyzeMandatoryIntermediates } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'

type Link = readonly [from: number, to: number]

function reaches(
  links: readonly Link[],
  from: number,
  to: number,
  removed = -1
) {
  const reached = new Set([from])
  let changed = true
  while (changed) {
    changed = false
    for (const [start, end] of links) {
      if (
        start !== removed &&
        end !== removed &&
        reached.has(start) &&
        !reached.has(end)
      ) {
        reached.add(end)
        changed = true
      }
    }
  }
  return reached.has(to)
}

function check(size: number, links: readonly Link[]) {
  const ids = Array.from({ length: size }, (_, id) => id).reverse()
  const graph = createGraphStore({
    nodes: ids.map((id) => ({ id })),
    edges: links.map(([source, target], id) => ({
      id,
      source,
      target,
      directed: true
    }))
  }).snapshot()

  for (const from of ids) {
    for (const to of ids) {
      if (from === to) continue
      const actual = analyzeMandatoryIntermediates(graph, from, to)
      if (!reaches(links, from, to)) {
        expect(actual.status).toBe('unreachable')
        continue
      }
      if (actual.status !== 'complete')
        throw new Error('Expected a reachable result')
      expect(actual.mandatoryNodeIds).toEqual(
        ids.filter(
          (id) => id !== from && id !== to && !reaches(links, from, to, id)
        )
      )
    }
  }
}

it('agrees with removing each inner node and closing reachability on small directed graphs', () => {
  const possible: Link[] = [
    [0, 1],
    [0, 2],
    [1, 0],
    [1, 2],
    [2, 0],
    [2, 1]
  ]
  for (let mask = 0; mask < 2 ** possible.length; mask += 1)
    check(
      3,
      possible.filter((_, index) => (mask & (1 << index)) !== 0)
    )

  let state = 158
  function sample(count: number) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return (state >>> 16) % count
  }
  for (let iteration = 0; iteration < 128; iteration += 1) {
    const size = 4 + sample(5)
    const links: Link[] = []
    for (let start = 0; start < size; start += 1) {
      for (let end = 0; end < size; end += 1) {
        if (sample(4) !== 0) continue
        links.push([start, end])
        if (sample(5) === 0) links.push([start, end])
      }
    }
    check(size, links)
  }
})
