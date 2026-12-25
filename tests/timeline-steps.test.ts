// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { attachGraphTimeline, createGraphEngine } from '@graphspotlight/engine'
import type { GraphRenderer, RenderSnapshot } from '@graphspotlight/renderer'

describe('Timeline steps', () => {
  it('tells the renderer to blend while it plays, but not while it is moved', async () => {
    const drawn: RenderSnapshot[] = []
    const renderer: GraphRenderer = {
      mount() {},
      unmount() {},
      resize() {},
      render: (snapshot) => void drawn.push(snapshot),
      pick: () => null
    }
    const engine = createGraphEngine({
      graph: {
        nodes: [1, 2].map((id) => ({ id, position: { x: id, y: 0 } }))
      },
      renderer
    })
    engine.mount(document.createElement('div'))
    const last = () => {
      engine.render()
      return drawn.at(-1)!
    }
    const stopped = new Promise<void>((resolve) => {
      const timeline = attachGraphTimeline(
        document.createElement('div'),
        engine,
        {
          nodeTime: ({ id }) => Number(id),
          playDurationMs: 50,
          onPlayingChange: (playing) => {
            if (!playing) setTimeout(resolve)
          }
        }
      )
      timeline.setTime(1)
      expect(last().nodes).toHaveLength(1)
      expect(last().blend).toBeUndefined()
      timeline.play()
    })
    await stopped
    expect(last().nodes).toHaveLength(2)
    expect(last().blend).toBe(true)
    engine.destroy()
  })
})
