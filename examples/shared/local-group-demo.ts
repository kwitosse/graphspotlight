import type { RawGraph } from '@graphora/core'
import { observeDemoFit } from './demo-fit.js'
import {
  createGroupBackgroundLayer,
  createLocalGroupLayoutController,
  groupViewNodeId,
  type GraphEngine
} from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import {
  createHtmlNodeLayer,
  type CanvasGraphRenderer,
  type HtmlGraphLayer,
  type HtmlNodeMeasurementHost,
  type HtmlNodeCardContext
} from '@graphora/renderer'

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
  node: { fill: '#0f766e', strokeWidth: 2 },
  label: { visible: false }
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
      article.className = 'group-card'
      const title = document.createElement('strong'),
        button = document.createElement('button')
      button.textContent = 'Select'
      button.onclick = () => inspect(context)
      const update = () => {
        title.textContent = context.node.label ?? context.node.key
        article.style.width = `${width(context.node.key)}px`
      }
      article.append(title, document.createElement('br'), button)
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
    createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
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
  button('Grow pinned API card', () => {
    large = !large
    impossible = false
  })
  button('Oversized card conflict', () => {
    impossible = !impossible
  })
  button('Filter nested member', () => {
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
  button('Delete nested member', () =>
    engine.store.applyBatch([{ type: 'remove-node', id: 'new' }])
  )
  button('Select Worker', () =>
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['b']
    })
  )
  button('Inspect source and view', () => refresh())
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
