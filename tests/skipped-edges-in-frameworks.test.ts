// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { mounts, settle, useFrameworks } from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

const nodes = [
  { id: 'a', position: { x: 0, y: 0 } },
  { id: 'b', position: { x: 100, y: 0 } }
]
const good = { id: 'ab', source: 'a', target: 'b' }
const broken = {
  nodes,
  edges: [good, { id: 'ax', source: 'a', target: 'x' }]
}

describe.each(mounts)('invalidEdges in %s', (_name, mountGraph) => {
  it('draws the rest and reports each new list once', async () => {
    const edgesSkipped = vi.fn()
    const error = vi.fn()
    const graph = await mountGraph(
      { graph: broken, invalidEdges: 'skip' },
      { edgesSkipped, error }
    )
    const drawn = () =>
      graph
        .engine()
        .store.getEdges()
        .map(({ id }) => id)
    expect(drawn()).toEqual(['ab'])
    expect(edgesSkipped.mock.calls).toEqual([
      [[expect.objectContaining({ id: 'ax', source: 'a', target: 'x' })]]
    ])
    // Other props do not report the same edges again.
    await graph.update({ interactive: false })
    expect(edgesSkipped).toHaveBeenCalledOnce()

    await graph.update({ graph: { nodes, edges: [good] } })
    expect(edgesSkipped).toHaveBeenLastCalledWith([])
    await graph.update({ graph: { nodes, edges: [] } })
    expect(edgesSkipped).toHaveBeenCalledTimes(2)
    expect(drawn()).toEqual([])

    await graph.update({
      graph: { nodes, edges: [good, { id: 'yb', source: 'y', target: 'b' }] }
    })
    expect(edgesSkipped).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'yb' })
    ])
    expect(drawn()).toEqual(['ab'])
    expect(error).not.toHaveBeenCalled()
  })

  it('warns when nobody listens', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const id = `only-${_name}`
    await mountGraph({
      graph: { nodes, edges: [good, { id, source: 'a', target: id }] },
      invalidEdges: 'skip'
    })
    await settle()
    expect(warn.mock.calls.flat().join('\n')).toMatch(
      new RegExp(`skipped 1 invalid edge\\. .*${id}`)
    )
  })
})

describe.each(mounts)('without invalidEdges in %s', (_name, mountGraph) => {
  it('rejects the graph as before', async () => {
    const edgesSkipped = vi.fn()
    const graph = await mountGraph(
      { graph: { nodes, edges: [good] } },
      { edgesSkipped, error: () => {} }
    )
    await graph.update({ graph: broken }).catch(() => {})
    // The last valid picture stays.
    expect(graph.engine().store.getEdges()).toHaveLength(1)
    expect(edgesSkipped).not.toHaveBeenCalled()
  })
})
