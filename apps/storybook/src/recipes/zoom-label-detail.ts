import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  createCanvasImageVisual,
  createViewport,
  resolveDisplayDetail,
  type CanvasImageAsset,
  type CanvasNodeVisual,
  type DisplayDetailDecision
} from '@graphspotlight/renderer'

const services = [
  {
    id: 'orders',
    name: 'Orders API',
    short: 'API',
    icon: 'Server router',
    x: -75
  },
  {
    id: 'queue',
    name: 'Order queue',
    short: 'Queue',
    icon: 'Queue device',
    x: 75
  }
] as const

type ServiceId = (typeof services)[number]['id']
type IconStatus = 'overview' | 'loading' | 'ready' | 'fallback'

export const zoomLimits = { minZoom: 0.65, maxZoom: 1.3 } as const

export interface ZoomLabelDetailState {
  readonly zoom: number
  readonly tier: 'overview' | 'detail'
  readonly services: readonly {
    id: ServiceId
    name: string
    icon: string
    iconStatus: IconStatus
    selected: boolean
    focused: boolean
  }[]
}

/** The host supplies its own image URLs and accessible descriptions. */
export function mountZoomLabelDetail(
  host: HTMLElement,
  iconUrls: Readonly<Record<ServiceId, string>>,
  publish: (state: ZoomLabelDetailState) => void
) {
  const cache = createCanvasImageCache({ maxEntries: services.length })
  const assets = new Map<ServiceId, CanvasImageAsset>()
  const visuals = new Map<ServiceId, CanvasNodeVisual>()
  const unsubscribe: (() => void)[] = []
  let decision: DisplayDetailDecision | undefined

  const renderer = new CanvasGraphRenderer({
    labels: { mode: 'all' },
    visuals: {
      node(node) {
        if (decision?.nodeLabels !== 'all') return null
        const service = services.find(({ id }) => id === node.id)
        return service ? (visuals.get(service.id) ?? null) : null
      }
    }
  })
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: services.map(({ id, x, name }) => ({
        id,
        position: { x, y: 0 },
        data: { name }
      })),
      edges: [
        { id: 'enqueue', source: 'orders', target: 'queue', directed: true }
      ]
    },
    viewport: createViewport({
      width: host.clientWidth,
      height: host.clientHeight,
      zoom: 0.8,
      ...zoomLimits
    }),
    theme: {
      backgroundColor: '#f3f7f7',
      node: { radius: 20, fill: '#dbe9ee', stroke: '#315866', strokeWidth: 2 },
      edge: {
        stroke: '#547482',
        strokeWidth: 2,
        arrow: { end: true, size: 9 }
      },
      label: { fontSize: 15, fontWeight: '600', fill: '#142f3a' }
    },
    interactionStyles: {
      selection: { node: { stroke: '#2550a3', strokeWidth: 4 } },
      focus: { node: { stroke: '#825024', strokeWidth: 4 } }
    }
  })
  engine.mount(host)

  function iconStatus(id: ServiceId): IconStatus {
    if (decision?.nodeLabels !== 'all') return 'overview'
    const state = assets.get(id)?.getState()
    if (state?.status === 'ready') return 'ready'
    return !state || state.status === 'loading' ? 'loading' : 'fallback'
  }

  function report() {
    const interaction = engine.getInteractionState()
    publish({
      zoom: engine.getViewport().zoom,
      tier: decision?.nodeLabels === 'all' ? 'detail' : 'overview',
      services: services.map(({ id, name, icon }) => ({
        id,
        name,
        icon,
        iconStatus: iconStatus(id),
        selected: interaction.selectedNodeIds.includes(id),
        focused: interaction.focusedNodeId === id
      }))
    })
  }

  function acquireIcons() {
    // Keep ready and failed handles for the lifetime of this view.
    if (assets.size > 0) return
    for (const { id } of services) {
      const asset = cache.acquire(iconUrls[id])
      assets.set(id, asset)
      visuals.set(id, createCanvasImageVisual(asset, { width: 40, height: 40 }))
      unsubscribe.push(
        asset.subscribe(() => {
          if (decision?.nodeLabels === 'all') renderer.invalidateVisuals()
          report()
        })
      )
    }
  }

  function updateDetail() {
    const view = engine.viewSnapshot()
    const previous = decision
    decision = resolveDisplayDetail(
      { mode: 'auto', nodeMinZoom: 0.9, zoomHysteresis: 0.15 },
      {
        zoom: engine.getViewport().zoom,
        visibleNodeCount: view.nodes.length,
        visibleEdgeCount: view.edges.length
      },
      previous
    )
    if (previous?.nodeLabels !== decision.nodeLabels) {
      const detail = decision.nodeLabels === 'all'
      if (detail) acquireIcons()
      // Use the policy to choose application text. Additional labels keep the
      // source topology and the renderer's ordinary label placement together.
      engine.setAdditionalLabels(
        services.map(({ id, short, name }) => ({
          id: `zoom-label-${id}`,
          ownerType: 'node',
          ownerId: id,
          text: detail ? name : short,
          screenOffset: { x: 0, y: 40 }
        }))
      )
      renderer.invalidateVisuals()
    }
    report()
  }

  const detachInput = attachGraphInput(host, engine, renderer, {
    onViewportChange: updateDetail,
    onSelectionChange(selection) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        ...selection
      })
      report()
    }
  })
  updateDetail()

  return {
    setZoom(zoom: number) {
      engine.setViewport({ zoom })
      updateDetail()
    },
    focus(id: ServiceId) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        focusedNodeId: id
      })
      report()
    },
    select(id: ServiceId) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: [id],
        selectedEdgeIds: []
      })
      report()
    },
    exportSvg() {
      engine.render()
      return renderer.exportSvg({
        scope: 'viewport',
        unsupportedVisuals: 'omit'
      })
    },
    destroy() {
      detachInput()
      for (const remove of unsubscribe) remove()
      cache.dispose()
      engine.destroy()
    }
  }
}
