import { afterTwoAnimationFrames, runAdoptionPage, timed } from './common'

// Harness control: same protocol and fixture, no library. Its memory deltas
// show what the protocol itself leaves behind (parsed objects, JIT, GC).
runAdoptionPage(
  {
    name: 'control',
    version: 'none',
    renderer: 'none',
    settings: ['parses the fixture text and keeps the object until dispose']
  },
  async (text, context) => {
    context.mark('parse')
    let raw: unknown
    const parseMs = timed(() => {
      raw = JSON.parse(text)
    })[1]
    context.mark('first-draw')
    await afterTwoAnimationFrames()
    return {
      measurements: { parseMs },
      unavailable: [],
      dispose() {
        raw = undefined
        void raw
      }
    }
  }
)
