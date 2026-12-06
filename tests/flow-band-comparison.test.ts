import { describe, expect, it } from 'vitest'
import { planFlowBands } from '../apps/storybook/src/recipes/flow-band-comparison'

type Node = Parameters<typeof planFlowBands>[0][number]
type Link = Parameters<typeof planFlowBands>[1][number]

const nodes: Node[] = [
  { id: 'a', label: 'A', stage: 0, order: 0 },
  { id: 'b', label: 'B', stage: 0, order: 1 },
  { id: 'm', label: 'Mixer', stage: 1, order: 0 },
  { id: 'x', label: 'X', stage: 2, order: 0 },
  { id: 'y', label: 'Y', stage: 2, order: 1 },
  { id: 'z', label: 'Z', stage: 2, order: 2 }
]

const links: Link[] = [
  { id: 'am', source: 'a', target: 'm', weight: 5, capacity: 10 },
  { id: 'bm', source: 'b', target: 'm', weight: 3, capacity: 6 },
  { id: 'mx', source: 'm', target: 'x', weight: 6, capacity: 8 },
  { id: 'my', source: 'm', target: 'y', weight: 2, capacity: 4 },
  { id: 'mz', source: 'm', target: 'z', weight: 0, capacity: 2 }
]

describe('flow-band comparison host geometry', () => {
  it('packs both sides of the mixer and preserves original values and IDs', () => {
    const input = structuredClone({ nodes, links })
    const original = structuredClone(input)
    const model = planFlowBands(input.nodes, input.links)

    expect(input).toEqual(original)
    expect(model.total).toBe(8)
    expect(
      model.bands.map(({ id, weight, capacity, width, x0, x1 }) => [
        id,
        weight,
        capacity,
        width,
        (x1 - x0) * width
      ])
    ).toEqual([
      ['am', 5, 10, 45, 7380],
      ['bm', 3, 6, 27, 4428],
      ['mx', 6, 8, 54, 8856],
      ['my', 2, 4, 18, 2952],
      ['mz', 0, 2, 0, 0]
    ])
    const mixer = model.nodes.find(({ id }) => id === 'm')!
    expect(mixer.height).toBe(72)
    for (const [adjacent, side] of [
      [model.bands.filter(({ target }) => target === 'm'), 'y1'],
      [model.bands.filter(({ source }) => source === 'm'), 'y0']
    ] as const) {
      let cursor = mixer.y - mixer.height / 2
      for (const band of adjacent) {
        expect(band[side] - band.width / 2).toBe(cursor)
        cursor += band.width
      }
      expect(cursor).toBe(mixer.y + mixer.height / 2)
    }
  })

  it.each([{}, 1, '', null, undefined])(
    'rejects invalid runtime IDs (%j) on nodes, links and either endpoint',
    (value) => {
      // Simulate a consumer supplying untyped data to the copied recipe.
      const id = value as unknown as string
      expect(() => planFlowBands([{ ...nodes[0], id }], [])).toThrow(
        /non-empty strings/
      )
      for (const field of ['id', 'source', 'target'] as const) {
        expect(() =>
          planFlowBands(nodes, [
            { ...links[0], [field]: id },
            ...links.slice(1)
          ])
        ).toThrow(/non-empty strings/)
      }
    }
  )

  it('rejects numeric 1 alongside string "1" in either ID namespace', () => {
    const numeric = 1 as unknown as string
    expect(() =>
      planFlowBands(
        [
          { ...nodes[0], id: numeric },
          { ...nodes[1], id: '1' }
        ],
        []
      )
    ).toThrow(/non-empty strings/)
    expect(() =>
      planFlowBands(nodes, [
        { ...links[0], id: numeric },
        { ...links[1], id: '1' },
        ...links.slice(2)
      ])
    ).toThrow(/non-empty strings/)
  })

  it('keeps non-empty IDs and endpoint references exactly as supplied', () => {
    const ids = [' 1', '1', 'm ', ' ', '01', 'z']
    const nodeIds = new Map(nodes.map((node, i) => [node.id, ids[i]]))
    const edgeIds = [' 1', '1', '1 ', ' ', '01']
    const originalLinks = links.map((link, i) => ({
      ...link,
      id: edgeIds[i],
      source: nodeIds.get(link.source)!,
      target: nodeIds.get(link.target)!
    }))
    const model = planFlowBands(
      nodes.map((node, i) => ({ ...node, id: ids[i] })),
      originalLinks
    )
    expect(model.nodes.map((node) => node.id)).toEqual(ids)
    expect(model.bands).toMatchObject(originalLinks)
  })

  it('is deterministic on shuffled input with parallel links', () => {
    const first = { ...links[0], id: 'am-1', weight: 4 }
    const second = { ...links[0], id: 'am-2', weight: 1 }
    const input = [second, ...links.slice(1), first]
    const model = planFlowBands(nodes, input)

    expect(planFlowBands([...nodes].reverse(), [...input].reverse())).toEqual(
      model
    )
    expect(model.bands.slice(0, 2).map(({ id, width }) => [id, width])).toEqual(
      [
        ['am-1', 36],
        ['am-2', 9]
      ]
    )
  })

  it('accepts balanced zero values as zero geometry for every original link', () => {
    const model = planFlowBands(
      nodes,
      links.map((link) => ({ ...link, weight: 0 }))
    )
    expect(model.total).toBe(0)
    expect(model.bands.map(({ id, width }) => [id, width])).toEqual(
      links.map(({ id }) => [id, 0])
    )
    expect(model.nodes.every(({ height }) => height === 3)).toBe(true)
  })

  it.each([-1, 0.5, Number.NaN, Infinity, null, undefined])(
    'rejects an invalid flow value %s',
    (weight) => {
      expect(() =>
        planFlowBands(nodes, [
          { ...links[0], weight: weight as number },
          ...links.slice(1)
        ])
      ).toThrow(/whole flow units within capacity/)
    }
  )

  it.each([{ capacity: 0 }, { capacity: 4 }, { capacity: 33 }])(
    'rejects an invalid capacity %o',
    (edit) => {
      expect(() =>
        planFlowBands(nodes, [{ ...links[0], ...edit }, ...links.slice(1)])
      ).toThrow(/whole flow units within capacity/)
    }
  )

  it.each([
    [{ target: 'missing' }, /known endpoints/],
    [{ target: 'x' }, /adjacent stages/],
    [{ source: 'm', target: 'b' }, /adjacent stages/],
    [{ id: 'bm' }, /Link IDs/],
    [{ weight: 4 }, /balance at Mixer/]
  ] as const)('rejects malformed topology or imbalance %o', (edit, error) => {
    expect(() =>
      planFlowBands(nodes, [{ ...links[0], ...edit }, ...links.slice(1)])
    ).toThrow(error)
  })

  it('rejects duplicate node positions and caps stage size and quantity', () => {
    expect(() =>
      planFlowBands([...nodes, { ...nodes[0], id: 'extra' }], links)
    ).toThrow(/distinct ID and ordered slot/)
    const extra = [3, 4].map((order) => ({
      id: 'extra-' + order,
      label: 'Extra',
      stage: 2 as const,
      order
    }))
    expect(() => planFlowBands([...nodes, ...extra], links)).toThrow(
      /four nodes/
    )
    const heavy = links.map((link) => ({
      ...link,
      weight: link.weight * 3,
      capacity: 32
    }))
    // Keep individual values in range and the mixer balanced.
    heavy[2].weight = 16
    heavy[3].weight = 8
    expect(() => planFlowBands(nodes, heavy)).toThrow(/16 flow units/)
  })
})
