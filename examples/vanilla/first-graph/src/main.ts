/// <reference types="vite/client" />
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import { createViewport } from '@graphspotlight/renderer'
import {
  createServiceRenderer,
  graphFromText,
  graphMessage,
  initialRecords,
  prefersDark,
  themeFor,
  themes,
  watchColorScheme
} from '../../../shared/first-own-graph'
import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')!
const form = document.querySelector<HTMLFormElement>('#data-form')!
const input = document.querySelector<HTMLTextAreaElement>('#records')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const clicked = document.querySelector<HTMLOutputElement>('#clicked')!
input.value = JSON.stringify(initialRecords, null, 2)
let graph = graphFromText(input.value)
const theme = themes.blue // Choose themes.teal for a different default node color.
// The theme is fixed per engine, so a color-scheme change creates a new one.
function create(dark: boolean) {
  const renderer = createServiceRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    layout: createCircularLayout({
      radius: 120,
      startAngle: (5 * Math.PI) / 6
    }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: themeFor(theme, dark)
  })
  engine.mount(container)
  engine.onLifecycle('render:after', ({ reasons }) => {
    if (reasons.includes('resize')) engine.fitToView({ padding: 48 })
  })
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
  return {
    engine,
    destroy() {
      disposeInput()
      engine.destroy()
    }
  }
}
let view = create(prefersDark())
const stopWatching = watchColorScheme((dark) => {
  view.destroy()
  view = create(dark)
  void draw()
})
status.textContent = graphMessage(graph.nodes.length)
async function draw(): Promise<void> {
  try {
    await view.engine.runLayout({
      fitToView: { padding: 48 }
    })
  } catch (error) {
    status.textContent = `Layout failed: ${String(error)}`
  }
}
function load(event: SubmitEvent): void {
  event.preventDefault()
  try {
    const next = graphFromText(input.value) // Validate before changing the engine.
    view.engine.loadGraph(next)
    graph = next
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
  stopWatching()
  view.destroy()
}
window.addEventListener('pagehide', dispose, { once: true })
if (import.meta.hot) import.meta.hot.dispose(dispose)
