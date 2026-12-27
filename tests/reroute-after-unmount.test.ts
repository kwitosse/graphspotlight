import { expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const graph = {
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}

// The only test in this file, because the router loads once per page.
it('stops when the graph is gone before the router has loaded', async () => {
  const failed = vi.fn()
  process.on('unhandledRejection', failed)
  try {
    const engine = createGraphEngine({
      graph,
      layout: createHierarchicalLayout(),
      rerouteOnDrag: true
    })
    await engine.runLayout()
    engine.updateNodePosition('a', { x: 0, y: -90 })
    engine.nodesMoved(['a'])
    engine.destroy()
    await vi.dynamicImportSettled()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(failed).not.toHaveBeenCalled()
  } finally {
    process.off('unhandledRejection', failed)
  }
})
