import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import { createReactHtmlNodeLayer, useGraphSelector } from '@graphora/react'
import {
  CanvasGraphRenderer,
  createHtmlNodeLayer,
  createViewport,
  worldToScreen,
  type HtmlNodeCardContext
} from '@graphora/renderer'

const surface = document.querySelector<HTMLElement>('#surface')!
const inspector = document.querySelector<HTMLElement>('#inspector')!
const vanilla = new URLSearchParams(location.search).get('mode') === 'vanilla'
const renderer = new CanvasGraphRenderer<{ revision: number }>()
const engine = createGraphEngine<{ revision: number }>({
  graph: {
    nodes: Array.from({ length: 24 }, (_, index) => ({
      id: String(index),
      label: `Service ${index}`,
      data: { revision: 0 },
      position: {
        x: 110 + (index % 4) * 180,
        y: 95 + Math.floor(index / 4) * 145
      }
    })),
    edges: []
  },
  viewport: createViewport({
    width: 720,
    height: 420,
    center: { x: 360, y: 210 }
  }),
  renderer
})

const counts = {
  inspectorRenders: 0,
  inspectorCommits: 0,
  inspectorSetups: 0,
  inspectorCleanups: 0,
  cardRequests: 0,
  cardRenders: 0,
  cardCommits: 0,
  cardSetups: 0,
  cardCleanups: 0,
  graphSubscriptions: 0,
  graphUnsubscriptions: 0,
  snapshots: 0,
  measurementReports: 0,
  offsetReads: 0,
  frames: 0
}
for (const dimension of ['offsetWidth', 'offsetHeight'] as const) {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    dimension
  )!
  Object.defineProperty(HTMLElement.prototype, dimension, {
    ...descriptor,
    get(this: HTMLElement) {
      const card = '[data-graphora-html-node]'
      if (this.matches(card) || this.parentElement?.matches(card))
        counts.offsetReads++
      return descriptor.get!.call(this)
    }
  })
}
const snapshot = engine.snapshot.bind(engine)
engine.snapshot = () => {
  counts.snapshots++
  return snapshot()
}
const on = engine.on.bind(engine)
engine.on = (event, listener) => {
  const off = on(event, listener)
  if (event !== 'graph:changed') return off
  counts.graphSubscriptions++
  return () => {
    counts.graphUnsubscriptions++
    off()
  }
}
const measure = engine.updateNodeMeasurements.bind(engine)
engine.updateNodeMeasurements = (measurements, options) => {
  counts.measurementReports += measurements.length
  return measure(measurements, options)
}
engine.onLifecycle('render:after', () => counts.frames++)

type Snapshot = ReturnType<typeof engine.snapshot>
type CardContext = HtmlNodeCardContext<{ revision: number }, unknown>
const countNodes = (source: Snapshot | null) => source?.nodes.length ?? 0
const firstLabel = (source: Snapshot | null) => source?.nodes[0]?.label ?? ''
const firstRevision = (source: Snapshot | null) =>
  source?.nodes[0]?.data?.revision ?? 0

function Inspector() {
  counts.inspectorRenders++
  const count = useGraphSelector(engine, countNodes)
  const label = useGraphSelector(engine, firstLabel)
  const revision = useGraphSelector(engine, firstRevision)
  React.useLayoutEffect(() => {
    counts.inspectorCommits++
  })
  React.useEffect(() => {
    counts.inspectorSetups++
    return () => {
      counts.inspectorCleanups++
    }
  }, [])
  return <output>{[count, label, revision].join(' / ')}</output>
}

function Card({ context }: { context: CardContext }) {
  counts.cardRenders++
  React.useLayoutEffect(() => {
    counts.cardCommits++
  })
  React.useEffect(() => {
    counts.cardSetups++
    return () => {
      counts.cardCleanups++
    }
  }, [])
  return (
    <article>
      <strong>{context.node.label}</strong>
      <label>
        Note <input aria-label={`Note ${context.node.id}`} />
      </label>
      <details>
        <summary>Details</summary>
        <div>Deployment notes for this service.</div>
      </details>
    </article>
  )
}

engine.mount(surface)
const detach = attachGraphInput(surface, engine, renderer)
const shared = { id: 'cards', measurements: engine, maxMounted: 8 }
const inspectorRoot = vanilla ? null : createRoot(inspector)
inspectorRoot?.render(
  <React.StrictMode>
    <Inspector />
  </React.StrictMode>
)
const cards = renderer.addLayer(
  vanilla
    ? createHtmlNodeLayer({
        ...shared,
        mountCard(element, context: CardContext) {
          const article = document.createElement('article')
          article.innerHTML =
            '<strong></strong><label>Note <input></label><details><summary>Details</summary><div>Deployment notes for this service.</div></details>'
          const title = article.querySelector('strong')!
          article
            .querySelector('input')!
            .setAttribute('aria-label', `Note ${context.node.id}`)
          const update = (next: CardContext) => {
            counts.cardRequests++
            title.textContent = next.node.label ?? ''
          }
          update(context)
          element.append(article)
          return { update }
        }
      })
    : createReactHtmlNodeLayer({
        ...shared,
        createRoot,
        renderCard(context: CardContext) {
          counts.cardRequests++
          return (
            <React.StrictMode>
              <Card context={context} />
            </React.StrictMode>
          )
        }
      })
)
function updateVanillaInspector() {
  const current = engine.snapshot()
  inspector.textContent = [
    countNodes(current),
    firstLabel(current),
    firstRevision(current)
  ].join(' / ')
}
const offInspector = vanilla
  ? engine.on('graph:changed', updateVanillaInspector)
  : () => {}
if (vanilla) updateVanillaInspector()

let destroyed = false
let revision = 0
document.querySelector('#patch')!.addEventListener('click', () => {
  engine.store.updateNodeData('0', { revision: ++revision })
})
document.querySelector('#pan')!.addEventListener('click', () => {
  engine.setViewport({ center: { x: 374, y: 210 } })
})
document.querySelector('#select')!.addEventListener('click', () => {
  engine.setInteractionState({ selectedNodeIds: ['0'] })
})
document.querySelector('#destroy')!.addEventListener('click', () => {
  if (destroyed) return
  destroyed = true
  inspectorRoot?.unmount()
  offInspector()
  cards.dispose()
  detach()
  engine.destroy()
  if (vanilla) inspector.replaceChildren()
})

Object.assign(window, {
  reactHtmlHoverPoint: () =>
    worldToScreen(engine.getViewport(), { x: 110, y: 385 }),
  readReactHtmlEvidence: () => ({
    ...counts,
    selected: destroyed ? [] : engine.getInteractionState().selectedNodeIds,
    hovered: destroyed ? null : engine.getInteractionState().hoveredNodeId,
    measured: engine.getNodeMeasurements(),
    mounted: surface.querySelectorAll('article').length
  })
})
