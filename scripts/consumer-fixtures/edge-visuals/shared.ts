import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual,
  type ViewportPartial
} from '@graphspotlight/renderer'

export type LinkData = { utilization: number; width: number }
export type Engine = GraphEngine<unknown, LinkData>
export type Renderer = CanvasGraphRenderer<unknown, LinkData>
export const theme = {
  backgroundColor: '#f1f5f9',
  node: { radius: 12, fill: '#17304c' },
  edge: { stroke: '#163049' }
}
const rows = [
  { id: 'empty', y: -160, utilization: 0, width: 18 },
  { id: 'narrow', y: -90, utilization: 72, width: 18 },
  { id: 'wide', y: -20, utilization: 72, width: 36 },
  { id: 'full', y: 60, utilization: 100, width: 36 },
  { id: 'curve', y: 160, utilization: 72, width: 20 }
]
export const graph: RawGraph<unknown, LinkData> = {
  nodes: rows.flatMap(({ id, y }) => [
    { id: id + '-left', position: { x: -260, y } },
    { id: id + '-right', position: { x: 260, y } }
  ]),
  edges: rows
    .map(({ id, utilization, width }) => ({
      id,
      source: id + '-left',
      target: id + '-right',
      data: { utilization, width }
    }))
    .concat({
      id: 'alternate',
      source: 'curve-left',
      target: 'curve-right',
      data: { utilization: 0, width: 14 }
    })
}
const useAccessor = new URLSearchParams(location.search).has('accessor')
export const visuals = {
  edge: createWaterpipeEdgeVisual<unknown, LinkData>({
    utilization: useAccessor ? (edge) => edge.data?.utilization : 'utilization',
    getWidth: (edge) => edge.data?.width,
    override: (edge) => (edge.id === 'alternate' ? null : undefined)
  })
}
export const presetOnly = new URLSearchParams(location.search).has('preset')
let selected: unknown
export const selectedEdge = () => selected
export const select = (id: unknown, renderer?: Renderer) => {
  selected = id
  renderer?.invalidateVisuals()
  const output = document.querySelector<HTMLOutputElement>('#picked')!
  output.value = String(id)
  output.dataset.count = String(Number(output.dataset.count ?? 0) + 1)
}
const dialog = document.querySelector<HTMLDialogElement>('#details-dialog')!
let detailsTrigger: HTMLElement | undefined
dialog.addEventListener('close', () => {
  const fallback = document.querySelector<HTMLElement>('#fallback')
  ;(detailsTrigger?.isConnected ? detailsTrigger : fallback)?.focus()
})
export function inspect(id: unknown, trigger: HTMLElement) {
  const output = document.querySelector<HTMLOutputElement>('#detail')!
  output.value = String(id)
  output.dataset.count = String(Number(output.dataset.count ?? 0) + 1)
  detailsTrigger = trigger
  dialog.showModal()
}
export function expose(
  engine: Engine,
  renderer: Renderer | undefined,
  destroy: () => void
) {
  Object.assign(window, {
    edgeFixture: {
      position: () => engine.getViewport(),
      setViewport: (viewport: ViewportPartial) => engine.setViewport(viewport),
      move: () =>
        engine.startLayout(
          {
            name: 'verification-route',
            capabilities: { edgeRoutes: true, nodeGeometry: 'required' },
            run(snapshot, context) {
              const edge = snapshot.edges.find((item) => item.id === 'curve')!
              const a = snapshot.nodes.find(
                (node) => node.key === edge.sourceKey
              )!.position!
              const b = snapshot.nodes.find(
                (node) => node.key === edge.targetKey
              )!.position!
              return {
                positions: [],
                bounds: snapshot.bounds,
                provenance: context!.geometry!.provenance,
                edgeRoutes: {
                  mode: 'replace',
                  items: [
                    {
                      id: edge.id,
                      key: edge.key,
                      kind: 'polyline',
                      points: [a, { x: -160, y: 111 }, { x: 180, y: 121 }, b]
                    }
                  ]
                }
              }
            }
          },
          {
            fitToView: false,
            measureNodes: {},
            output: { edgeRoutes: 'required' }
          }
        ).finished,
      remove: () => engine.store.removeEdge('curve'),
      png: (edgeId?: string) =>
        renderer?.exportImage({
          type: 'image/png',
          ...(edgeId
            ? { scope: 'selection', nodeIds: [], edgeIds: [edgeId] }
            : {})
        }),
      destroy
    }
  })
}
