import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createBrowserWorkerLayout } from '@graphspotlight/layouts/browser'
import {
  CanvasGraphRenderer,
  type HtmlGraphLayer
} from '@graphspotlight/renderer'

const nodes = [
  { id: 'gateway', label: 'Gateway', position: { x: -92, y: -46 } },
  { id: 'orders', label: 'Orders', position: { x: 0, y: 32 } },
  { id: 'store', label: 'Store', position: { x: 92, y: -20 } }
]

const template = document.createElement('template')
template.innerHTML = `
  <style>
    :host { display: block; max-width: 42rem; }
    .surface { position: relative; height: 14rem; background: #f4f7fa; }
    .node { position: absolute; transform: translate(-50%, -50%); pointer-events: auto; }
    button { font: inherit; color: #102a43; background: #fff; border: 1px solid #486581; padding: .35rem .5rem; }
    button[aria-pressed="true"] { background: #b3e0f2; }
    button:focus-visible, .surface:focus-visible { outline: 3px solid #035388; outline-offset: 2px; }
  </style>
  <button type="button" data-run>Run layout</button>
  <button type="button" data-stop disabled>Stop layout</button>
  <p role="status">Layout idle</p>
  <div class="surface" role="region" aria-label="Service graph" tabindex="0"></div>
`

function mountGraph(root: ShadowRoot) {
  const surface = root.querySelector<HTMLElement>('.surface')!
  const run = root.querySelector<HTMLButtonElement>('[data-run]')!
  const stop = root.querySelector<HTMLButtonElement>('[data-stop]')!
  const status = root.querySelector<HTMLElement>('[role="status"]')!
  const controls = new AbortController()
  const cards = new Map<GraphId, HTMLButtonElement>()
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes,
      edges: [
        { id: 'requests', source: 'gateway', target: 'orders' },
        { id: 'writes', source: 'orders', target: 'store' }
      ]
    }
  })
  const layout = createBrowserWorkerLayout({
    name: 'service-row',
    createWorker: () =>
      new Worker(new URL('./layout-worker.ts', import.meta.url), {
        type: 'module'
      })
  })

  engine.mount(surface)
  const detachInput = attachGraphInput(surface, engine, renderer)
  const layer: HtmlGraphLayer = {
    id: 'service-buttons',
    type: 'html',
    input: 'exclusive',
    coordinates: 'screen',
    mount(container, context) {
      container.style.pointerEvents = 'none'
      for (const node of nodes) {
        const button = container.ownerDocument.createElement('button')
        button.className = 'node'
        button.type = 'button'
        button.textContent = node.label
        button.addEventListener(
          'click',
          () => {
            engine.setInteractionState({ selectedNodeIds: [node.id] })
            button.dispatchEvent(
              new CustomEvent('node-select', {
                detail: { id: node.id },
                bubbles: true,
                composed: true
              })
            )
          },
          { signal: context.signal }
        )
        cards.set(node.id, button)
        container.append(button)
      }
      context.onCleanup(() => cards.clear())
    },
    update(_container, { snapshot, worldToScreen }) {
      for (const node of snapshot.nodes) {
        const button = cards.get(node.id)
        if (!button) continue
        const { x, y } = worldToScreen(node.position)
        button.style.left = `${x}px`
        button.style.top = `${y}px`
        button.setAttribute(
          'aria-pressed',
          String(snapshot.interaction.selectedNodeIds.includes(node.id))
        )
      }
    }
  }
  renderer.addLayer(layer)
  engine.render()

  let active: ReturnType<typeof engine.startLayout> | undefined
  function show(message: string) {
    const focused = root.activeElement
    status.textContent = message
    stop.disabled = active === undefined
    run.disabled = active !== undefined
    if (focused === run && active) stop.focus()
    if (focused === stop && !active) run.focus()
  }
  function cancel() {
    const job = active
    active = undefined
    job?.cancel()
  }
  run.addEventListener(
    'click',
    () => {
      const job = engine.startLayout(layout)
      active = job
      show('Layout running')
      void job.finished.then(
        () => {
          if (active !== job) return
          active = undefined
          show('Layout complete')
        },
        (error: unknown) => {
          if (active !== job) return
          active = undefined
          show(`Layout failed: ${String(error)}`)
        }
      )
    },
    { signal: controls.signal }
  )
  stop.addEventListener(
    'click',
    () => {
      cancel()
      show('Layout stopped')
    },
    { signal: controls.signal }
  )

  return () => {
    controls.abort()
    cancel()
    detachInput()
    layout.dispose()
    engine.destroy()
  }
}

class ServiceGraph extends HTMLElement {
  readonly #root = this.attachShadow({ mode: 'open' })
  #cleanup: (() => void) | undefined

  connectedCallback() {
    if (this.#cleanup) return
    this.#root.replaceChildren(template.content.cloneNode(true))
    this.#cleanup = mountGraph(this.#root)
  }

  disconnectedCallback() {
    const cleanup = this.#cleanup
    this.#cleanup = undefined
    try {
      cleanup?.()
    } finally {
      this.#root.replaceChildren()
    }
  }
}

customElements.define('service-graph', ServiceGraph)
