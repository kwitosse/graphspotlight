import { createGraphEngine } from '@graphspotlight/engine'
import type { LayoutResult } from '@graphspotlight/layouts'
import { createIntegrationInspector } from './inspector.js'

export function createInspectorFixture(
  options: Parameters<typeof createGraphEngine>[0] = {}
) {
  const engine = createGraphEngine({
    ...options,
    graph: {
      nodes: [
        {
          id: 'visible',
          label: 'Visible · fill basis',
          position: { x: -120, y: 0 }
        },
        { id: 'hidden', label: 'Filtered service', position: { x: 0, y: -90 } },
        {
          id: 'plain',
          label: 'No fill contribution',
          position: { x: 130, y: 0 }
        }
      ],
      edges: [
        { id: 'hidden-edge', source: 'visible', target: 'hidden' },
        { id: 'visible-edge', source: 'visible', target: 'plain' }
      ]
    }
  })
  const inspector = createIntegrationInspector(engine)
  const calls = { filter: 0, fill: 0 }
  let failInstalledFilter = false
  function filter(fail = false) {
    const ticket = inspector.begin('filter')
    try {
      const result = engine.setViewFilters([
        {
          id: 'fixture-hide-service',
          kind: 'node-filter',
          predicate(node) {
            calls.filter++
            if (fail || failInstalledFilter)
              throw new Error('Synthetic filter failure')
            const keep = node.id !== 'hidden'
            inspector.callback(
              'filter',
              node.id === 'hidden' ? keep : undefined
            )
            return keep
          }
        }
      ])
      inspector.finish(ticket, result.ok)
      return result.ok
    } catch (error) {
      inspector.finish(ticket, false)
      throw error
    }
  }
  function fill(fail = false) {
    const ticket = inspector.begin('fill')
    try {
      engine.setStyleRules({
        nodes: (['blue', 'amber'] as const).map((color) => ({
          id: `fixture-${color}`,
          when: (node) => node.id === 'visible',
          appearance() {
            calls.fill++
            inspector.callback('fill', undefined, color)
            if (fail && color === 'amber')
              throw new Error('Synthetic style failure')
            return { node: { fill: color === 'blue' ? '#2563eb' : '#d97706' } }
          }
        }))
      })
      inspector.finish(ticket, true)
      return true
    } catch {
      inspector.finish(ticket, false)
      return false
    }
  }
  const complete = {
    name: 'fixture-complete',
    run: () => ({ positions: [], bounds: null })
  }
  function pending() {
    let resolve!: (value: LayoutResult) => void,
      reject!: (error: unknown) => void
    const promise = new Promise<LayoutResult>((ok, fail) => {
      resolve = ok
      reject = fail
    })
    const handle = engine.startLayout({
      name: 'fixture-pending',
      run: () => promise
    })
    inspector.correlate(handle.runId)
    const settled = handle.finished.then(
      () => 'resolved' as const,
      () => 'rejected' as const
    )
    return {
      handle,
      settled,
      resolve: () => resolve({ positions: [], bounds: null }),
      reject: () => reject(new Error('Synthetic layout failure'))
    }
  }
  async function layout(
    scenario:
      | 'completed'
      | 'stale'
      | 'superseded'
      | 'cancelled'
      | 'failed'
      | 'destroyed'
  ) {
    if (scenario === 'completed') {
      const handle = engine.startLayout(complete)
      inspector.correlate(handle.runId)
      await handle.finished
      return handle.runId
    }
    const job = pending()
    if (scenario === 'stale')
      engine.store.updateNodeData('plain', { changed: true })
    if (scenario === 'superseded') {
      const replacement = engine.startLayout(complete)
      inspector.correlate(replacement.runId)
      await replacement.finished
    }
    if (scenario === 'cancelled') job.handle.cancel()
    if (scenario === 'failed') job.reject()
    if (scenario === 'destroyed') engine.destroy()
    await job.settled
    job.resolve()
    return job.handle.runId
  }
  return {
    engine,
    inspector,
    calls,
    filter,
    fill,
    pending,
    layout,
    staleView() {
      failInstalledFilter = false
      filter()
      failInstalledFilter = true
      engine.store.updateNodeData('plain', { changed: true })
    },
    recover() {
      failInstalledFilter = false
      return filter()
    }
  }
}
