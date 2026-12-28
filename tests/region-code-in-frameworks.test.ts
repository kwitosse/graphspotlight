// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

import { mounts, settle, useFrameworks } from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
let loads = 0
// Code that loads is kept for later graphs. Code that fails is asked for again,
// so every framework can show that it asks.
vi.mock('../packages/interactions/src/region-gesture.js', () => {
  loads++
  throw new Error('offline')
})
useFrameworks()

describe.each(mounts)('%s', (_name, mountGraph) => {
  it('loads region selection when it is turned on, before any touch', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const graph = await mountGraph({
      graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] },
      interactive: { regionSelection: false }
    })
    await settle()
    loads = 0
    await graph.update({
      interactive: { regionSelection: { shape: 'rectangle' } }
    })
    await vi.waitFor(() => expect(loads).toBeGreaterThan(0))
    // Nobody has tried to select anything yet.
    expect(warn).not.toHaveBeenCalled()
  })
})
