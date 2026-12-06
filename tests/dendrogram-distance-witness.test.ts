import { createGraphStore } from '@graphspotlight/core'
import { createTreeLayout } from '@graphspotlight/layouts'
import { expect, it } from 'vitest'

it('cannot tell two different distance cuts apart from their identical tree geometry', () => {
  const ids = ['a', 'b', 'c', 'd'] as const
  const edges = [
    { source: 'all', target: 'ab' },
    { source: 'all', target: 'cd' },
    { source: 'ab', target: 'a' },
    { source: 'ab', target: 'b' },
    { source: 'cd', target: 'c' },
    { source: 'cd', target: 'd' }
  ].map((edge) => ({ ...edge, directed: true }))
  function positions(ab: number, cd: number) {
    const nodes = [
      ...ids.map((id) => ({ id, data: 0 })),
      { id: 'ab', data: ab },
      { id: 'cd', data: cd },
      { id: 'all', data: 7 }
    ]
    return createTreeLayout({ rootIds: ['all'] }).run(
      createGraphStore({ nodes, edges }).snapshot()
    ).positions
  }
  // For samples on a line, single linkage cuts at each adjacent gap > 3.
  function cutAtThree(samples: readonly number[]) {
    const groups: string[][] = []
    for (const [index, id] of ids.entries()) {
      if (index === 0 || samples[index] - samples[index - 1] > 3)
        groups.push([])
      groups.at(-1)!.push(id)
    }
    return groups
  }
  expect(positions(2, 5)).toEqual(positions(5, 2))
  expect(cutAtThree([0, 2, 9, 14])).toEqual([['a', 'b'], ['c'], ['d']])
  expect(cutAtThree([0, 5, 12, 14])).toEqual([['a'], ['b'], ['c', 'd']])
})
