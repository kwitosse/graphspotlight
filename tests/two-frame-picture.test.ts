import { createGraphEngine } from '@graphspotlight/engine'
import { createGridLayout } from '@graphspotlight/layouts'
import { describe, expect, it, vi } from 'vitest'

describe('large new pictures', () => {
  it.each([
    { count: 1_500, first: ['prepare'], second: ['prepare', 'render'] },
    { count: 20, first: ['render'], second: ['render'] }
  ])(
    'draws a new picture of $count nodes in one frame or two',
    async ({ count, first, second }) => {
      const frames: (() => void)[] = []
      vi.stubGlobal('requestAnimationFrame', (next: () => void) =>
        frames.push(next)
      )
      vi.stubGlobal('cancelAnimationFrame', () => {})
      const calls: string[] = []
      const pictures: unknown[] = []
      const note = (call: string) => (snapshot: unknown) => {
        calls.push(call)
        pictures.push(snapshot)
      }
      const renderer = {
        mount() {},
        unmount() {},
        resize() {},
        pick: () => null,
        prepare: note('prepare'),
        render: note('render')
      }
      const engine = createGraphEngine({
        graph: { nodes: Array.from({ length: count }, (_, id) => ({ id })) },
        renderer,
        resizeObserverFactory: null
      })
      const showFrame = () => frames.splice(0).forEach((frame) => frame())
      engine.mount({} as HTMLElement)
      showFrame()
      calls.length = pictures.length = 0
      await engine.startLayout(createGridLayout()).finished
      showFrame()
      expect(calls).toEqual(first)
      showFrame()
      expect(calls).toEqual(second)
      // The second frame draws exactly what the first one has prepared.
      expect(new Set(pictures).size).toBe(1)
      engine.destroy()
      vi.unstubAllGlobals()
    }
  )
})
