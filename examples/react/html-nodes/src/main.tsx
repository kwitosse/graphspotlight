import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createGraphEngine, createGroupBackgroundLayer } from '@graphora/engine'
import { createHierarchicalLayout } from '@graphora/layouts'
import { attachGraphInput } from '@graphora/interactions'
import { createReactHtmlNodeLayer } from '@graphora/react'
import {
  CanvasGraphRenderer,
  createHtmlNodeLayer,
  createViewport,
  type HtmlNodeCardContext,
  type GraphLayerHandle
} from '@graphora/renderer'
import { observeDemoFit } from '../../../shared/demo-fit'
import './style.css'

const surface = document.querySelector<HTMLElement>('#graph')!
const status = document.querySelector<HTMLOutputElement>('#status')!
const renderer = new CanvasGraphRenderer()
const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'api', label: 'API', position: { x: -140, y: -40 } },
      { id: 'worker', label: 'Worker', position: { x: 160, y: 80 } },
      { id: 'far', label: 'Distant', position: { x: 3000, y: 0 } }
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
    node: { fill: '#2563eb', radius: 16, strokeWidth: 2 },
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
function ReactCard({ context }: { context: HtmlNodeCardContext }) {
  const [note, setNote] = React.useState(context.node.label ?? '')
  const [expanded, setExpanded] = React.useState(false)
  React.useEffect(() => {
    setNote(context.node.label ?? '')
  }, [context.node.label])
  return (
    <article className="node-card">
      <strong>{context.node.label ?? String(context.node.id)}</strong>
      <label>
        Note{' '}
        <input
          aria-label={`${context.node.id} note`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <div className="actions">
        <button type="button" onClick={() => inspect(context)}>
          Inspect
        </button>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Details
        </button>
      </div>
      {expanded && (
        <div className="details">
          Application-owned details resize the shared measured body.
        </div>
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
            const article = document.createElement('article')
            article.className = 'node-card'
            const title = document.createElement('strong')
            title.textContent = context.node.label ?? String(context.node.id)
            const label = document.createElement('label')
            label.textContent = 'Note '
            const input = document.createElement('input')
            input.setAttribute('aria-label', `${context.node.id} note`)
            input.value = context.node.label ?? ''
            label.append(input)
            const actions = document.createElement('div')
            actions.className = 'actions'
            const inspectButton = document.createElement('button')
            inspectButton.textContent = 'Inspect'
            const detailsButton = document.createElement('button')
            detailsButton.textContent = 'Details'
            detailsButton.setAttribute('aria-expanded', 'false')
            const details = document.createElement('div')
            details.className = 'details'
            details.textContent =
              'Application-owned details resize the shared measured body.'
            details.hidden = true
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
            article.append(title, label, actions, details)
            content.append(article)
            return {
              update(next) {
                context = next
                title.textContent = next.node.label ?? String(next.node.id)
              },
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
    : 'Use vanilla cards'
})
document.querySelector('#remount')!.addEventListener('click', () => {
  cards.dispose()
  installCards()
})
document
  .querySelector('#zoom')!
  .addEventListener('click', () =>
    engine.setViewport({ zoom: engine.getViewport().zoom === 1 ? 1.5 : 1 })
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
