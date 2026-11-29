import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'
import { createPerformanceGraph } from './fixture'

/** Real Canvas mount/remount/cache/dispose workload, without force-layout noise. */
export async function runLifecycleWorkload(cycles = 30, nodeCount = 1000) {
  if (
    !Number.isInteger(cycles) ||
    cycles < 1 ||
    cycles > 100 ||
    !Number.isInteger(nodeCount) ||
    nodeCount < 2 ||
    nodeCount > 10000
  ) {
    throw new RangeError('Use 1–100 cycles and 2–10000 nodes.')
  }
  const started = performance.now()
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-1000px;width:640px;height:480px'
  document.body.append(host)
  let mounts = 0
  try {
    for (let cycle = 0; cycle < cycles; cycle += 1) {
      const graph = createPerformanceGraph({
        nodeCount,
        edgeCount: nodeCount * 3
      })
      const renderer = new CanvasGraphRenderer()
      const engine = createGraphEngine({
        graph: {
          ...graph,
          nodes: graph.nodes.map((node, index) => ({
            ...node,
            position: { x: (index % 50) * 25, y: Math.floor(index / 50) * 25 }
          }))
        },
        renderer,
        viewport: createViewport({ width: 640, height: 480 })
      })
      try {
        for (let mount = 0; mount < 2; mount += 1) {
          engine.mount(host)
          engine.render()
          engine.pick({ x: 320, y: 240 })
          engine.pick({ x: -100000, y: -100000 })
          if (host.querySelectorAll('canvas').length !== 1)
            throw new Error('Mount did not own exactly one canvas.')
          mounts += 1
          engine.unmount()
          if (
            host.childElementCount !== 0 ||
            renderer.pick({ x: 320, y: 240 })?.type !== 'canvas'
          )
            throw new Error('Unmount retained a scene or DOM node.')
        }
      } finally {
        engine.destroy()
      }
      if (host.childElementCount !== 0)
        throw new Error('Destroy retained DOM children.')
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  } finally {
    host.remove()
  }
  return {
    cycles,
    nodeCount,
    mounts,
    elapsedMs: performance.now() - started,
    remainingHostNodes: host.childElementCount
  }
}

declare global {
  interface Window {
    __GRAPHORA_LIFECYCLE__?: typeof runLifecycleWorkload
  }
}

window.__GRAPHORA_LIFECYCLE__ = runLifecycleWorkload
const button = document.querySelector<HTMLButtonElement>('#lifecycle')
button?.addEventListener('click', async () => {
  button.disabled = true
  const help = document.querySelector('#lifecycle-help')!
  help.textContent =
    'Run lifecycle workload is unavailable while its current workload is running.'
  const output = document.querySelector('#lifecycle-status')!
  try {
    const result = await runLifecycleWorkload()
    output.textContent = `${result.mounts} mounts, ${result.cycles} destroys; no retained host children.`
  } catch (error) {
    output.textContent = String(error)
  } finally {
    button.disabled = false
    help.textContent = ''
  }
})
