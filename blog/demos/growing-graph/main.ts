import { createGraphEngine, type GraphViewFilter } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createAtlasTheme } from '@graphspotlight/renderer'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import '../../../examples/shared/product.css'
import { labels, run, stepCount, type StepData } from './run'
import './style.css'

type Point = { readonly x: number; readonly y: number }

const page = document.documentElement
const slider = document.querySelector<HTMLInputElement>('#step')!
const count = document.querySelector<HTMLOutputElement>('#count')!
const play = document.querySelector<HTMLButtonElement>('#play')!
const fit = { padding: 14, maxZoom: 1.1, extent: 'rendered' } as const
let shown = 5

const viewFilters: readonly GraphViewFilter<StepData, StepData>[] = [
  {
    id: 'started',
    kind: 'node-filter',
    predicate: ({ data }) => data!.order < shown
  }
]

function themeFor() {
  const { theme } = createAtlasTheme(colorMode(page))
  return { ...theme, node: { ...theme.node, radius: 18 } }
}

function createPanel(kind: 'again' | 'once') {
  const container = document.querySelector<HTMLElement>(`#${kind}`)!
  const status = document.querySelector<HTMLElement>(`#${kind}-status`)!
  const renderer = new CanvasGraphRenderer<StepData, StepData>({
    labels: { mode: 'automatic', minZoom: 100 }
  })
  renderer.addLayer({
    id: 'numbers',
    type: 'canvas',
    order: 'decoration',
    coordinates: 'world',
    draw(context, { snapshot }) {
      const text = getComputedStyle(page).getPropertyValue('--product-text')
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.font = '600 18px system-ui, sans-serif'
      context.fillStyle = text
      for (const { data, position } of snapshot.nodes)
        context.fillText(String(data!.order + 1), position.x, position.y + 1)
    }
  })
  const engine = createGraphEngine<StepData, StepData>({
    graph: run,
    layout: createHierarchicalLayout<StepData, StepData>({
      direction: 'LR',
      rankSpacing: 66,
      nodeSpacing: 44
    }),
    renderer,
    theme: themeFor()
  })
  let before = new Map<string, Point>()

  function report(): void {
    const { nodes } = engine.viewSnapshot()
    // A layout may shift the whole picture. Only places relative to the first
    // step count as movement.
    const origin = nodes[0]?.position ?? { x: 0, y: 0 }
    const now = new Map<string, Point>()
    for (const { id, position } of nodes)
      if (position)
        now.set(String(id), {
          x: position.x - origin.x,
          y: position.y - origin.y
        })
    let moved = 0
    let stayed = 0
    for (const [id, old] of before) {
      const point = now.get(id)
      if (!point) continue
      if (Math.hypot(point.x - old.x, point.y - old.y) > 0.5) moved++
      else stayed++
    }
    before = now
    const known = moved + stayed
    status.textContent =
      known === 0 ? 'Use the slider' : `${moved} of ${known} known nodes moved`
    container.setAttribute(
      'aria-label',
      `Graph with ${now.size} of ${stepCount} steps. ${status.textContent}.`
    )
  }

  return {
    async start() {
      engine.mount(container)
      // One layout for the whole run, while nothing is hidden.
      await engine.runLayout()
      engine.fitToView(fit)
      engine.setViewFilters(viewFilters)
      if (kind === 'again') {
        await engine.runLayout()
        engine.fitToView(fit)
      }
      report()
      new ResizeObserver(() => {
        // The camera keeps room for the steps that are still hidden.
        if (kind === 'once') engine.setViewFilters([])
        engine.fitToView(fit)
        if (kind === 'once') engine.setViewFilters(viewFilters)
      }).observe(container)
    },
    async update() {
      engine.refreshView()
      if (kind === 'again') {
        await engine.runLayout()
        engine.fitToView(fit)
      }
      report()
    },
    recolor() {
      engine.setTheme(themeFor())
    }
  }
}

const panels = [createPanel('again'), createPanel('once')]
let timer = 0
let busy = false
let waiting = false

/** Shows the newest step, and never starts two layouts at once. */
async function show(): Promise<void> {
  shown = Number(slider.value)
  count.textContent = `${shown} of ${stepCount}: ${labels[shown - 1]}`
  slider.setAttribute('aria-valuetext', count.textContent)
  if (busy) {
    waiting = true
    return
  }
  busy = true
  do {
    waiting = false
    for (const panel of panels) await panel.update()
  } while (waiting)
  busy = false
}

function stop(): void {
  clearInterval(timer)
  timer = 0
  play.textContent = 'Play'
}

slider.max = String(stepCount)
slider.addEventListener('input', () => {
  stop()
  void show()
})
play.addEventListener('click', () => {
  if (timer) return stop()
  if (shown === stepCount) slider.value = '1'
  else slider.value = String(shown + 1)
  void show()
  play.textContent = 'Pause'
  timer = window.setInterval(() => {
    slider.value = String(shown + 1)
    void show()
    if (shown === stepCount) stop()
  }, 900)
})
watchColorMode(page, () => panels.forEach((panel) => panel.recolor()))
count.textContent = `${shown} of ${stepCount}: ${labels[shown - 1]}`
slider.setAttribute('aria-valuetext', count.textContent)
void Promise.all(panels.map((panel) => panel.start()))
