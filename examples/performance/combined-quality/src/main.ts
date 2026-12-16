import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds
} from '@graphspotlight/renderer'
import {
  createCombinedQualityFixture,
  type CombinedQualityOptions
} from './fixture.js'
import { runCombinedQuality } from './workload.js'
import './style.css'

export interface QualityBrowserApi {
  run(options?: CombinedQualityOptions): ReturnType<typeof runCombinedQuality>
  lifecycle(
    cycles?: number,
    nodeCount?: number
  ): Promise<{
    cycles: number
    allDisposed: boolean
    reports: {
      ownership: Awaited<ReturnType<typeof runCombinedQuality>>['ownership']
      sourceNodes: number
    }[]
  }>
}
const api: QualityBrowserApi = {
  run: (options) => runCombinedQuality(options),
  async lifecycle(cycles = 10, nodeCount = 180) {
    if (!Number.isSafeInteger(cycles) || cycles < 1 || cycles > 30)
      throw new RangeError('Quality lifecycle batches use1–30 cycles.')
    const reports = []
    for (let index = 0; index < cycles; index++) {
      const report = await runCombinedQuality(
        { nodeCount, detail: 'auto' },
        { fullCompanion: true }
      )
      reports.push({
        ownership: report.ownership,
        sourceNodes: report.baseFacts.sourceNodes
      })
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    return {
      cycles,
      allDisposed: reports.every((report) =>
        Object.values(report.ownership.final).every((value) => value === 0)
      ),
      reports
    }
  }
}
declare global {
  interface Window {
    __GRAPHORA_QUALITY__: QualityBrowserApi
  }
}
window.__GRAPHORA_QUALITY__ = api
const host = document.querySelector<HTMLElement>('#graph')!
const fixture = createCombinedQualityFixture({ nodeCount: 25 })
const renderer = new CanvasGraphRenderer({ labels: { mode: 'automatic' } })
const engine = createGraphEngine({
  graph: fixture.graph,
  renderer,
  viewport: createViewport({
    width: host.clientWidth,
    height: host.clientHeight
  })
})
engine.mount(host)
function fitPreview() {
  engine.setViewport(
    fitBounds(engine.getViewport(), engine.snapshot().bounds, {
      padding: { top: 40, bottom: 74, left: 40, right: 40 }
    })
  )
}
fitPreview()
engine.onLifecycle('render:after', ({ reasons }) => {
  if (reasons.includes('resize')) fitPreview()
})
engine.render()
host.dataset.ready = 'true'
const status = document.querySelector<HTMLOutputElement>('#status')!
status.value = 'Idle reference preview ready. No measurement has run.'
for (const [id, action] of [
  ['run', () => api.run({ nodeCount: 180 })],
  ['lifecycle', () => api.lifecycle(1, 180)]
] as const) {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`)!
  button.addEventListener('click', () => {
    button.disabled = true
    status.value = 'Running an instrumented session…'
    void action()
      .then((report) => {
        document.querySelector('#result')!.textContent = JSON.stringify(
          report,
          null,
          2
        )
        status.value = 'Session completed and disposed.'
      })
      .catch((error) => {
        status.value = error instanceof Error ? error.message : String(error)
      })
      .finally(() => {
        button.disabled = false
      })
  })
}
window.addEventListener(
  'pagehide',
  () => {
    engine.destroy()
  },
  { once: true }
)
