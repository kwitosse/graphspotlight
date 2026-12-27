import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createObstacleRouter } from '@graphspotlight/layouts'

// In a file of its own: Storybook runs the other router tests in a browser,
// where a test must not replace the scheduler.
describe('pauses of the obstacle router', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lets the page respond without the wait of a timer where the browser can', async () => {
    const engine = createGraphEngine({
      graph: {
        nodes: Array.from({ length: 60 }, (_, id) => ({
          id,
          position: { x: (id % 10) * 100, y: Math.floor(id / 10) * 100 }
        })),
        edges: Array.from({ length: 55 }, (_, id) => ({
          id,
          source: id,
          target: id + 5
        }))
      },
      theme: { node: { radius: 20 } }
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry())
    const run = () =>
      createObstacleRouter().run(engine.snapshot(), {
        geometry: engine.getLayoutGeometry()!
      })
    const expected = await run()
    const pause = vi.fn(async () => undefined)
    vi.stubGlobal('scheduler', { yield: pause })
    // Every look at the clock finds that the page has waited long enough.
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 10))
    expect(await run()).toEqual(expected)
    expect(pause).toHaveBeenCalled()
    engine.destroy()
  })
})
