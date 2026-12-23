import type { GraphId, RawGraph } from '@graphspotlight/core'
import { observeDemoFit } from './demo-fit.js'
import {
  createGroupBackgroundLayer,
  createLocalGroupLayoutController,
  groupViewNodeId,
  type GraphEngine
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  createHtmlNodeLayer,
  type CanvasGraphRenderer,
  type HtmlGraphLayer,
  type HtmlNodeMeasurementHost,
  type HtmlNodeCardContext
} from '@graphspotlight/renderer'

export const localGroupGraph = (): RawGraph => ({
  nodes: [
    {
      id: 'a',
      label: 'API · hard pin',
      position: { x: -110, y: -110 },
      attributes: { businessX: 14 }
    },
    { id: 'b', label: 'Worker · releasable', position: { x: 104, y: -35 } },
    { id: 'new', label: 'New nested member' },
    {
      id: 'outside',
      label: 'Database · controlled',
      position: { x: 0, y: 203 }
    }
  ],
  edges: [
    { id: 'external', source: 'a', target: 'outside' },
    { id: 'inner', source: 'a', target: 'b' },
    { id: 'nested', source: 'b', target: 'new' }
  ]
})
export const localGroupTheme = {
  backgroundColor: '#f8fafc',
  node: { fill: '#0f766e', stroke: '#cbd5e1', strokeWidth: 1 },
  label: { visible: false }
}
const memberRoles: Readonly<Record<string, string>> = {
  a: 'Hard pin',
  b: 'Releasable',
  new: 'Nested member',
  outside: 'Controlled'
}
/**
 * Card text for both Vanilla and React cards: the layout role moves out of
 * the label into the eyebrow, so the title is just the service name.
 */
export function localGroupCardText(node: {
  readonly id: GraphId
  readonly label?: string
}): {
  readonly kind: 'member' | 'group'
  readonly role: string
  readonly title: string
} {
  const role = memberRoles[String(node.id)]
  const label = node.label ?? String(node.id)
  return role === undefined
    ? { kind: 'group', role: 'Collapsed group', title: label }
    : { kind: 'member', role, title: label.split(' · ')[0] ?? label }
}
export type LocalGroupCardFactory = (
  host: HtmlNodeMeasurementHost,
  width: (key: string) => number,
  inspect: (context: HtmlNodeCardContext) => void
) => HtmlGraphLayer
export const vanillaGroupCards: LocalGroupCardFactory = (
  measurements,
  width,
  inspect
) =>
  createHtmlNodeLayer({
    id: 'local-group-cards',
    measurements,
    minZoom: 0,
    maxMounted: 20,
    maxCardSize: { width: 1100, height: 360 },
    estimatedSize: { width: 170, height: 80 },
    mountCard(element, context) {
      const article = document.createElement('article')
      article.className = 'graphora-node-card group-card'
      const eyebrow = document.createElement('small'),
        role = document.createElement('span'),
        title = document.createElement('strong'),
        row = document.createElement('div'),
        button = document.createElement('button')
      eyebrow.className = 'graphora-node-card__eyebrow'
      title.className = 'graphora-node-card__title'
      row.className = 'graphora-node-card__row'
      button.className = 'graphora-node-card__button'
      button.type = 'button'
      button.textContent = 'Select'
      button.onclick = () => inspect(context)
      const update = () => {
        const text = localGroupCardText(context.node)
        role.textContent = text.role
        title.textContent = text.title
        title.title = text.title
        button.setAttribute('aria-label', `Select ${text.title} card`)
        article.dataset.kind = text.kind
        article.style.width = `${width(context.node.key)}px`
      }
      eyebrow.append(role)
      row.append(button)
      article.append(eyebrow, title, row)
      element.append(article)
      update()
      return {
        update(next) {
          context = next
          update()
        },
        dispose() {
          button.onclick = null
        }
      }
    }
  })
/** One public Engine workflow; React replaces only the HTML card rendering. */
export function attachLocalGroupDemo(
  engine: GraphEngine,
  renderer: CanvasGraphRenderer,
  surface: HTMLElement,
  controls: HTMLElement,
  status: HTMLElement,
  evidence: HTMLElement,
  cards: LocalGroupCardFactory = vanillaGroupCards
) {
  engine.setViewGroups({
    groups: [
      { id: 'services', label: 'Services', nodeIds: ['a', 'b'] },
      {
        id: 'nested',
        parentId: 'services',
        label: 'Nested team',
        nodeIds: ['new']
      }
    ],
    collapsedGroupIds: ['services', 'nested']
  })
  engine.setSyntheticNodePositions([
    { id: groupViewNodeId('services'), position: { x: 0, y: -100 } }
  ])
  const controller = createLocalGroupLayoutController(engine, {
    groups: [
      {
        groupId: 'services',
        bounds: { minX: -300, minY: -235, maxX: 300, maxY: 133 },
        releaseNodeIds: ['b']
      },
      {
        groupId: 'nested',
        bounds: { minX: -170, minY: -175, maxX: 300, maxY: 133 }
      }
    ],
    fixedNodeIds: ['a'],
    controlledNodeIds: ['outside'],
    requireMeasurements: true,
    insertion: { maxLocalDisplacement: 120 },
    measurementTimeoutMs: 1500
  })
  let large = false,
    impossible = false,
    hidden = false,
    disposed = false
  const inspect = (context: HtmlNodeCardContext) =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: [context.node.id]
    })
  const cardLayer = renderer.addLayer(
    cards(
      controller.measurements,
      (key) =>
        key === 'a' && impossible ? 900 : key === 'a' && large ? 330 : 170,
      inspect
    )
  )
  const backgrounds = renderer.addLayer(
    createGroupBackgroundLayer({
      id: 'local-group-boundaries',
      snapshot: () => engine.viewSnapshot(),
      fill: '#dbeafe',
      stroke: '#4f6c96'
    })
  )
  const stopFit = observeDemoFit(surface, engine, () => ({
    minX: -250,
    maxX: 250,
    minY: -235,
    maxY: 268
  }))
  const detach = attachGraphInput(surface, engine, renderer)
  const buttons: HTMLButtonElement[] = []
  const button = (label: string, action: () => unknown) => {
    const node = document.createElement('button')
    node.textContent = label
    node.type = 'button'
    node.onclick = () => {
      try {
        action()
        engine.render()
        refresh()
      } catch (error) {
        status.textContent = String(error)
      }
    }
    buttons.push(node)
    controls.append(node)
  }
  button('Open services', () => controller.open('services'))
  button('Close services', () => controller.close('services'))
  button('Open nested team', () => controller.open('nested'))
  button('Close nested team', () => controller.close('nested'))
  button('Enlarge the API card', () => {
    large = !large
    impossible = false
  })
  button('Try a card that is too large', () => {
    impossible = !impossible
  })
  button('Hide a nested service', () => {
    hidden = !hidden
    engine.setViewFilters(
      hidden
        ? [
            {
              id: 'nested-filter',
              kind: 'node-filter',
              predicate: (n) => n.id !== 'new'
            }
          ]
        : []
    )
  })
  button('Delete a nested service', () =>
    engine.store.applyBatch([{ type: 'remove-node', id: 'new' }])
  )
  button('Select Worker', () =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['b']
    })
  )
  button('Show graph data', () => refresh())
  function refresh() {
    if (disposed) return
    const state = controller.getState()
    status.textContent = `${state.status}${state.reason ? `: ${state.reason}` : ''}`
    evidence.textContent = JSON.stringify(
      {
        workflow: 'bounded world-space group regions; preserve-known reopening',
        state,
        source: engine.snapshot(),
        view: engine.viewSnapshot(),
        camera: engine.getViewport(),
        selection: engine.getInteractionState().selectedNodeIds,
        measurements: engine.getNodeMeasurements()
      },
      null,
      2
    )
  }
  const unsubscribe = controller.subscribe(refresh)
  const source = engine.onAny(refresh)
  engine.render()
  refresh()
  return {
    controller,
    dispose() {
      if (disposed) return
      disposed = true
      stopFit()
      unsubscribe()
      source()
      detach()
      controller.dispose()
      cardLayer.dispose()
      backgrounds.dispose()
      for (const button of buttons) button.remove()
    }
  }
}
