/// <reference types="vite/client" />
import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import { createCircularLayout } from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import {
  graphFromText,
  graphMessage,
  initialRecords,
  themes
} from '../../../shared/first-own-graph'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const form = document.querySelector<HTMLFormElement>('#data-form')!
const input = document.querySelector<HTMLTextAreaElement>('#records')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const clicked = document.querySelector<HTMLOutputElement>('#clicked')!
input.value = JSON.stringify(initialRecords, null, 2)
const graph = graphFromText(input.value)
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph,
  renderer,
  layout: createCircularLayout({ radius: 120 }),
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: themes.blue // Choose themes.teal for a different default node color.
})
engine.mount(container)
const disposeInput = attachGraphInput(container, engine, renderer, {
  onClick(pick) {
    clicked.textContent =
      pick?.type === 'node'
        ? `Node: ${pick.nodeId}`
        : pick?.type === 'edge'
          ? `Connection: ${pick.edgeId}`
          : 'Canvas: selection cleared.'
  }
})
status.textContent = graphMessage(graph.nodes.length)
async function draw(): Promise<void> {
  try {
    await engine.runLayout({ fitToView: { padding: 48 } })
  } catch (error) {
    status.textContent = `Layout failed: ${String(error)}`
  }
}
function load(event: SubmitEvent): void {
  event.preventDefault()
  try {
    const next = graphFromText(input.value) // Validate before changing the engine.
    engine.loadGraph(next)
    status.textContent = graphMessage(next.nodes.length)
    clicked.textContent = 'Nothing clicked yet.'
    void draw()
  } catch (error) {
    status.textContent = `Could not load data; previous graph kept. ${String(error)}`
  }
}
form.addEventListener('submit', load)
void draw()

function dispose(): void {
  window.removeEventListener('pagehide', dispose)
  form.removeEventListener('submit', load)
  disposeInput()
  engine.destroy()
}
window.addEventListener('pagehide', dispose, { once: true })
if (import.meta.hot) import.meta.hot.dispose(dispose)
