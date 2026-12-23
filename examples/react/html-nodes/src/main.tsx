import * as React from 'react'
import { createRoot } from 'react-dom/client'
import {
  createGraphEngine,
  createGroupBackgroundLayer
} from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createReactHtmlNodeLayer } from '@graphspotlight/react'
import {
  createHtmlNodeLayer,
  createViewport,
  type HtmlNodeCardContext,
  type GraphLayerHandle
} from '@graphspotlight/renderer'
import { projectedCard } from './card-projection'
import { observeDemoFit } from '../../../shared/demo-fit'
import '../../../shared/node-card.css'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
interface CardData {
  readonly role: string
  readonly status: 'healthy' | 'degraded' | 'offline'
  readonly meta: string
}
const statusText = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  offline: 'Offline'
} as const
/** Shared card text for React and vanilla cards; status is text, not only color. */
function cardText(context: HtmlNodeCardContext) {
  const data = context.node.data as CardData | undefined
  const status = data?.status ?? 'healthy'
  return {
    title: context.node.label ?? String(context.node.id),
    role: data?.role ?? 'Node',
    status,
    statusLabel: statusText[status],
    meta: data?.meta ?? ''
  }
}
const renderer = new DemoShellRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: [
      {
        id: 'api',
        label: 'API',
        position: { x: -140, y: -40 },
        data: {
          role: 'Service',
          status: 'healthy',
          meta: 'p95 120 ms · 3 replicas'
        }
      },
      {
        id: 'worker',
        label: 'Worker',
        position: { x: 160, y: 80 },
        data: {
          role: 'Queue worker',
          status: 'degraded',
          meta: '42 jobs waiting'
        }
      },
      {
        id: 'far',
        label: 'Distant',
        position: { x: 3000, y: 0 },
        data: {
          role: 'Edge cache',
          status: 'offline',
          meta: 'Last seen 2 h ago'
        }
      }
    ],
    edges: [{ id: 'work', source: 'api', target: 'worker', directed: true }]
  },
  renderer,
  layout: createHierarchicalLayout({ direction: 'LR', rankSpacing: 80 }),
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { fill: '#2563eb', radius: 16, stroke: '#cbd5e1', strokeWidth: 1 },
    label: { visible: false }
  }
})
engine.setViewGroups({
  groups: [{ id: 'services', label: 'Services', nodeIds: ['api', 'worker'] }]
})
renderer.addLayer(
  createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
)
let mounts = 0,
  cleanups = 0,
  destroyed = false,
  vanilla = false,
  filtered = false,
  reduced = false
let cards: GraphLayerHandle

function inspect(context: HtmlNodeCardContext) {
  engine.setInteractionState({
    ...engine.getInteractionState(),
    selectedNodeIds: [context.node.id],
    selectedEdgeIds: [],
    focusedNodeId: context.node.id,
    focusedEdgeId: null
  })
}
const detailsText = 'Application-owned details resize the shared measured body.'
function ReactCard({ context }: { context: HtmlNodeCardContext }) {
  const text = cardText(context)
  const [note, setNote] = React.useState('')
  const [expanded, setExpanded] = React.useState(false)
  // A reused id with new content starts with an empty draft.
  React.useEffect(() => {
    setNote('')
  }, [context.node.label])
  return (
    <article className="graphora-node-card node-card">
      <small className="graphora-node-card__eyebrow">
        <span>{text.role}</span>
        <span className="graphora-node-card__status" data-status={text.status}>
          {text.statusLabel}
        </span>
      </small>
      <strong className="graphora-node-card__title">{text.title}</strong>
      <span className="graphora-node-card__meta">{text.meta}</span>
      <input
        className="graphora-node-card__note"
        aria-label={`${context.node.id} note`}
        placeholder="Add a note…"
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="graphora-node-card__row">
        <button
          type="button"
          className="graphora-node-card__button"
          onClick={() => inspect(context)}
        >
          Inspect
        </button>
        <button
          type="button"
          className="graphora-node-card__button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Details
        </button>
      </div>
      {expanded && (
        <div className="graphora-node-card__details">{detailsText}</div>
      )}
    </article>
  )
}
function installCards() {
  const shared = { id: 'measured-cards', measurements: engine, maxMounted: 2 }
  cards = renderer.addLayer(
    vanilla
      ? createHtmlNodeLayer({
          ...shared,
          mountCard(content, initial) {
            mounts++
            let context = initial
            const element = <K extends keyof HTMLElementTagNameMap>(
              tag: K,
              className: string
            ) => {
              const node = document.createElement(tag)
              node.className = className
              return node
            }
            const article = element('article', 'graphora-node-card node-card')
            const eyebrow = element('small', 'graphora-node-card__eyebrow')
            const role = document.createElement('span')
            const status = element('span', 'graphora-node-card__status')
            eyebrow.append(role, status)
            const title = element('strong', 'graphora-node-card__title')
            const meta = element('span', 'graphora-node-card__meta')
            const input = element('input', 'graphora-node-card__note')
            input.setAttribute('aria-label', `${context.node.id} note`)
            input.placeholder = 'Add a note…'
            const actions = element('div', 'graphora-node-card__row')
            const inspectButton = element(
              'button',
              'graphora-node-card__button'
            )
            inspectButton.type = 'button'
            inspectButton.textContent = 'Inspect'
            const detailsButton = element(
              'button',
              'graphora-node-card__button'
            )
            detailsButton.type = 'button'
            detailsButton.textContent = 'Details'
            detailsButton.setAttribute('aria-expanded', 'false')
            const details = element('div', 'graphora-node-card__details')
            details.textContent = detailsText
            details.hidden = true
            const render = (next: HtmlNodeCardContext) => {
              const text = cardText(next)
              if (next.node.label !== context.node.label) input.value = ''
              context = next
              role.textContent = text.role
              status.textContent = text.statusLabel
              status.dataset.status = text.status
              title.textContent = text.title
              meta.textContent = text.meta
            }
            const onInspect = () => inspect(context)
            const onDetails = () => {
              details.hidden = !details.hidden
              detailsButton.setAttribute(
                'aria-expanded',
                String(!details.hidden)
              )
            }
            inspectButton.addEventListener('click', onInspect)
            detailsButton.addEventListener('click', onDetails)
            actions.append(inspectButton, detailsButton)
            article.append(eyebrow, title, meta, input, actions, details)
            content.append(article)
            render(context)
            return {
              update: render,
              dispose() {
                cleanups++
                inspectButton.removeEventListener('click', onInspect)
                detailsButton.removeEventListener('click', onDetails)
              }
            }
          }
        })
      : createReactHtmlNodeLayer({
          ...shared,
          createRoot(element) {
            mounts++
            const root = createRoot(element)
            return {
              render: (child) => root.render(child),
              unmount() {
                cleanups++
                root.unmount()
              }
            }
          },
          renderCard: (context) => <ReactCard context={context} />
        })
  )
}
function evidence() {
  if (destroyed) return
  const view = engine.viewSnapshot()
  status.dataset.state = JSON.stringify({
    viewport: engine.getViewport(),
    sourceVersion: engine.snapshot().version,
    measurements: engine.getNodeMeasurements(),
    nodes: view.nodes.map((node) => ({ id: node.id, position: node.position })),
    selected: engine.getInteractionState().selectedNodeIds,
    mounts,
    cleanups
  })
  status.value = `${surface.querySelectorAll('[data-graphora-html-node]').length} mounted cards; ${engine.getNodeMeasurements().length} retained measurements; ${mounts} mounts / ${cleanups} cleanups`
}
engine.onLifecycle('render:after', evidence)
engine.mount(surface)
const cardScene = { minX: -285, maxX: 285, minY: -264, maxY: 264 }
const stopFit = observeDemoFit(surface, engine, () => cardScene)
const detach = attachGraphInput(surface, engine, renderer)
installCards()
document
  .querySelector('#toggle')!
  .addEventListener('click', () =>
    cards.enabled ? cards.disable() : cards.enable()
  )
document.querySelector('#mode')!.addEventListener('click', () => {
  cards.dispose()
  vanilla = !vanilla
  installCards()
  document.querySelector('#mode')!.textContent = vanilla
    ? 'Use React cards'
    : 'Use plain HTML cards'
})
document.querySelector('#remount')!.addEventListener('click', () => {
  cards.dispose()
  installCards()
})
document
  .querySelector('#zoom')!
  .addEventListener('click', () =>
    engine.setViewport({ zoom: engine.getViewport().zoom >= 1.5 ? 1 : 1.5 })
  )
document
  .querySelector('#pan')!
  .addEventListener('click', () =>
    engine.setViewport({ center: { x: 3000, y: 0 } })
  )
document
  .querySelector('#reset')!
  .addEventListener('click', () =>
    engine.zoomToRectangle(cardScene, { padding: 16 })
  )
document.querySelector('#layout')!.addEventListener('click', () => {
  void engine.runLayout({ fitToView: { padding: 80 } }).catch((error) => {
    status.value = String(error)
  })
})
document.querySelector('#filter')!.addEventListener('click', () => {
  filtered = !filtered
  engine.setViewFilters(
    filtered
      ? [
          {
            id: 'hide-api',
            kind: 'node-filter',
            predicate: (node) => node.id !== 'api'
          }
        ]
      : []
  )
  document
    .querySelector('#filter')!
    .setAttribute('aria-pressed', String(filtered))
})
document.querySelector('#recreate')!.addEventListener('click', () => {
  engine.store.removeNode('api')
  engine.store.addNode({
    id: 'api',
    label: 'API replacement',
    position: { x: -140, y: -40 }
  })
})
document.querySelector('#detail')!.addEventListener('click', () => {
  reduced = !reduced
  engine.setDisplayDetail({ mode: reduced ? 'minimal' : 'off' })
  document
    .querySelector('#detail')!
    .setAttribute('aria-pressed', String(reduced))
})
document
  .querySelector('#clear')!
  .addEventListener('click', () => engine.setInteractionState({}))
document.querySelector('#export')!.addEventListener('click', () => {
  const image = renderer.exportImage()
  const link = document.querySelector<HTMLAnchorElement>('#download')!
  link.href = image.dataUrl
  link.dataset.omitted = image.omittedLayerIds?.join(',') ?? ''
  link.hidden = false
})
document.querySelector('#project')!.addEventListener('click', () => {
  renderer.setVisuals({ node: projectedCard })
  try {
    engine.render()
    const exports = [
      ['#card-png', renderer.exportImage()],
      ['#card-svg', renderer.exportSvg({ unsupportedVisuals: 'error' })]
    ] as const
    for (const [selector, image] of exports) {
      const link = document.querySelector<HTMLAnchorElement>(selector)!
      link.href = image.dataUrl
      link.dataset.omitted = image.omittedLayerIds?.join(',') ?? ''
      link.hidden = false
    }
  } finally {
    renderer.setVisuals({})
    engine.render()
  }
})
function destroy() {
  if (destroyed) return
  destroyed = true
  stopFit()
  detach()
  cards.dispose()
  engine.destroy()
  status.value = 'Graph destroyed'
  status.dataset.cleanupCount = String(cleanups)
  status.dataset.mountCount = String(mounts)
}
document.querySelector('#destroy')!.addEventListener('click', destroy)
window.addEventListener('pagehide', destroy, { once: true })
