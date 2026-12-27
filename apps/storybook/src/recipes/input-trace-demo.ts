import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  recordGraphInput,
  replayGraphInput,
  type InputTrace
} from './input-trace.js'

// The names stand for data that must not leave the company.
const services = (shift: number): RawGraph => ({
  nodes: [
    {
      id: 'billing-eu',
      label: 'Billing EU',
      position: { x: -110 + shift, y: 0 }
    },
    { id: 'ledger', label: 'Ledger', position: { x: 0, y: 0 } },
    { id: 'payout', label: 'Payout', position: { x: 110, y: 0 } }
  ],
  edges: [
    { source: 'billing-eu', target: 'ledger' },
    { source: 'ledger', target: 'payout' }
  ]
})

const create = (graph: RawGraph, view?: InputTrace['view']) => {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    ...(view && {
      viewport: {
        width: view.width,
        height: view.height,
        center: { x: view.x, y: view.y },
        zoom: view.zoom,
        minZoom: 0.1,
        maxZoom: 4
      }
    })
  })
  return { engine, renderer }
}

export function mountInputTrace(
  host: HTMLElement,
  publish: (trace: InputTrace) => void
) {
  const { engine, renderer } = create(services(0))
  engine.mount(host)
  let recorder = recordGraphInput(host, engine, renderer)
  let shift = 0
  let updateDuring: 'preserve' | 'replace' | null = null

  // Send the update in the middle of the next selection.
  const onMove = (event: PointerEvent) => {
    if (!updateDuring || event.buttons === 0) return
    const policy = updateDuring
    updateDuring = null
    shift = shift === 0 ? 20 : 0
    recorder.updateGraph(services(shift), policy)
  }
  const onUp = () => setTimeout(() => publish(recorder.trace()))
  host.addEventListener('pointermove', onMove)
  host.addEventListener('pointerup', onUp)

  return {
    /** Starts a new recording. The next selection gets the update. */
    prepare(policy: 'preserve' | 'replace') {
      recorder.dispose()
      recorder = recordGraphInput(host, engine, renderer)
      updateDuring = policy
      publish(recorder.trace())
    },
    /** True when a graph built from the trace alone does the same. */
    async replay(trace: InputTrace) {
      const again = await replayGraphInput(
        trace,
        document.createElement('div'),
        create
      )
      return JSON.stringify(again.steps) === JSON.stringify(trace.steps)
    },
    destroy() {
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerup', onUp)
      recorder.dispose()
      engine.destroy()
    }
  }
}
