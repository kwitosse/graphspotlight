import { expect, it } from 'vitest'
import { createGraphEngine, startInitialLayout } from '@graphspotlight/engine'

const element = (tagName: string) => ({
  tagName,
  style: { visibility: '' },
  hasAttribute: () => false
})

function mounted() {
  const canvas = element('CANVAS')
  const legend = element('ASIDE')
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render() {}
    },
    resizeObserverFactory: null
  })
  engine.mount({
    clientWidth: 400,
    clientHeight: 300,
    children: [canvas, legend]
  } as unknown as HTMLElement)
  return { canvas, legend, engine }
}

it('hides the drawing, not the app, until the nodes have positions', async () => {
  const { canvas, legend, engine } = mounted()
  const job = startInitialLayout(engine)!
  expect(canvas.style.visibility).toBe('hidden')
  expect(legend.style.visibility).toBe('')
  await job.finished
  expect(canvas.style.visibility).toBe('')
  expect(engine.snapshot().nodes.every((node) => node.position)).toBe(true)
  engine.destroy()
})

it('shows the drawing again when the initial layout is cancelled', async () => {
  const { canvas, engine } = mounted()
  const job = startInitialLayout(engine)!
  job.cancel()
  await job.finished.catch(() => {})
  expect(canvas.style.visibility).toBe('')
  engine.destroy()
})

it('keeps the drawing hidden while a newer initial layout runs', async () => {
  const { canvas, engine } = mounted()
  const placedWhenShown: boolean[] = []
  Object.defineProperty(canvas.style, 'visibility', {
    set(value: string) {
      if (value === '')
        placedWhenShown.push(
          engine.snapshot().nodes.every((node) => node.position)
        )
    }
  })
  const first = startInitialLayout(engine)!
  engine.loadGraph({ nodes: [{ id: 'c' }, { id: 'd' }], edges: [] })
  const second = startInitialLayout(engine)!
  await first.finished.catch(() => {})
  await second.finished
  expect(placedWhenShown).toEqual([true])
  engine.destroy()
})
