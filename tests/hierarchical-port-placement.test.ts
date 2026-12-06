import ELK from 'elkjs/lib/elk.bundled.js'
import { describe, expect, it } from 'vitest'
import {
  qualifyHierarchicalPortPlacement,
  stockPortSupport,
  type PortDirection,
  type PortPlacement
} from '../apps/storybook/src/recipes/hierarchical-port-placement'
import type { ElkJsonNode } from '@graphspotlight/layout-elk'

const elk = new ELK()

function offset(placed: PortPlacement, direction: PortDirection) {
  const review = placed.boxes.find(({ id }) => id === 'review')!
  const archive = placed.boxes.find(({ id }) => id === 'archive')!
  return direction === 'LR' ? review.y - archive.y : review.x - archive.x
}

describe.each(['LR', 'TB'] as const)('port-aware placement %s', (direction) => {
  it('moves the rank relative to the unchanged node-endpoint control when fixed outlets are swapped', async () => {
    const fixed = await qualifyHierarchicalPortPlacement(
      elk,
      direction,
      'fixed'
    )
    const swapped = await qualifyHierarchicalPortPlacement(
      elk,
      direction,
      'swapped'
    )
    if (fixed.status !== 'applied' || swapped.status !== 'applied')
      throw new Error('Both valid assignments must be applied.')
    expect(fixed.control).toEqual(swapped.control)
    expect(offset(fixed.placed, direction)).toBeLessThan(0)
    expect(offset(swapped.placed, direction)).toBeGreaterThan(0)
    expect(fixed).toEqual(
      await qualifyHierarchicalPortPlacement(elk, direction, 'fixed')
    )

    for (const { placed } of [fixed, swapped]) {
      const [payload, retry] = placed.paths
      expect(payload).toMatchObject({
        from: { id: 'payload:out' },
        to: { id: 'payload:in' }
      })
      expect(retry).toMatchObject({
        from: { id: 'retry:out' },
        to: { id: 'retry:in' }
      })
      expect(payload.points[0]).not.toEqual(retry.points[0])
      expect(payload.points.at(-1)).not.toEqual(retry.points.at(-1))
    }
  })

  it('selects the allowed outer side before layout and refuses a fixed occupied outlet before calling ELK', async () => {
    const requests: ElkJsonNode[] = []
    const observed = {
      layout(graph: ElkJsonNode) {
        requests.push(graph)
        return elk.layout(graph)
      }
    }
    const blocked = await qualifyHierarchicalPortPlacement(
      observed,
      direction,
      'blocked'
    )
    expect(blocked).toMatchObject({
      status: 'unsupported',
      rejected: [{ profile: 'occupied-slot' }]
    })
    expect(requests).toHaveLength(0)

    const alternate = await qualifyHierarchicalPortPlacement(
      observed,
      direction,
      'alternative'
    )
    if (alternate.status !== 'applied')
      throw new Error('The outer side is allowed.')
    expect(alternate.profile).toBe('outer-side')
    expect(alternate.rejected).toEqual(blocked.rejected)
    expect(requests).toHaveLength(2) // One comparison and one port-bound solve.
    expect(requests[1].edges?.[2].sources).toEqual(['copy:out'])
    expect(requests[1].children?.[0].layoutOptions).toEqual({
      'elk.portConstraints': 'FIXED_POS'
    })
    expect(alternate.placed.paths[2].from?.side).toBe(
      direction === 'LR' ? 'NORTH' : 'WEST'
    )
    expect(stockPortSupport).toMatchObject({
      status: 'unsupported',
      issues: [{ code: 'ports' }]
    })
  })

  it('rejects a same-side reordering under FIXED_SIDE instead of accepting the wrong fixed outlet', async () => {
    const replies: ElkJsonNode[] = []
    const sideOnly = {
      async layout(graph: ElkJsonNode) {
        const reply = await elk.layout({
          ...graph,
          children: graph.children?.map((node) =>
            node.layoutOptions
              ? {
                  ...node,
                  layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' }
                }
              : node
          )
        })
        replies.push(reply)
        return reply
      }
    }
    for (const mode of ['fixed', 'swapped'] as const) {
      await expect(
        qualifyHierarchicalPortPlacement(sideOnly, direction, mode)
      ).rejects.toThrow('ELK moved or omitted fixed port')
    }
    const boxes = (index: number) =>
      replies[index].children?.map(({ id, x, y }) => ({ id, x, y }))
    expect(boxes(1)).toEqual(boxes(3))
  })

  it('rejects a response that binds payload to the parallel retry port', async () => {
    const wrongEndpoint = {
      async layout(graph: ElkJsonNode) {
        const reply = await elk.layout(graph)
        return {
          ...reply,
          edges: reply.edges?.map((edge) =>
            edge.sources[0] === 'payload:out'
              ? { ...edge, sources: ['retry:out'] }
              : edge
          )
        }
      }
    }
    await expect(
      qualifyHierarchicalPortPlacement(wrongEndpoint, direction, 'fixed')
    ).rejects.toThrow('ELK changed the endpoint assignment for payload')
  })
})
