import {
  createGraphEngine,
  createGroupBackgroundLayer,
  createGroupControlLayer,
  createTreeCollapseFilter,
  createTreeControlLayer,
  getTreeBranches,
  installGraphExtension,
  type GraphTreeBranch,
  type GraphTreeTraversal
} from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const traversal: GraphTreeTraversal = 'outgoing'
const nodes = [
  { id: 'home', x: 0, y: -90 },
  { id: 'docs', x: -120, y: 0 },
  { id: 'blog', x: 120, y: 0 },
  { id: 'guide', x: -180, y: 90 },
  { id: 'reference', x: -60, y: 90 }
]
const groups = [{ id: 'help', label: 'Help', nodeIds: ['guide', 'reference'] }]
const summary = ({ id, label, collapsed, hiddenCount }: GraphTreeBranch) =>
  `${label} (${String(id)}): ${collapsed ? `${hiddenCount} hidden` : 'open'}`

/** The layers behind the React props, for an app without React. */
export function mountSiteMap(
  container: HTMLElement,
  overview: HTMLElement,
  report: (branches: string) => void
): () => void {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: nodes.map(({ id, x, y }) => ({
        id,
        label: id,
        position: { x, y }
      })),
      edges: [
        ['home', 'docs'],
        ['home', 'blog'],
        ['docs', 'guide'],
        ['docs', 'reference']
      ].map(([source, target]) => ({
        id: target!,
        source: source!,
        target: target!
      }))
    },
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    })
  })

  let closedNodes: readonly (string | number)[] = []
  let closedGroups: readonly string[] = []
  const toggled = <Id>(ids: readonly Id[], id: Id) =>
    ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
  const refresh = () => {
    engine.setViewFilters([
      createTreeCollapseFilter(closedNodes, { traversal, id: 'closed-pages' })
    ])
    engine.setViewGroups({ groups, collapsedGroupIds: closedGroups })
    report(
      getTreeBranches(engine.snapshot(), closedNodes, traversal)
        .map(summary)
        .join(', ')
    )
  }

  const boxes = { padding: 30, nestedPadding: 20 }
  const layers = [
    createGroupBackgroundLayer({
      ...boxes,
      nestedPadding: boxes.nestedPadding,
      labels: true,
      snapshot: () => engine.viewSnapshot()
    }),
    createGroupControlLayer({
      id: 'group-buttons',
      padding: boxes.padding,
      nestedPadding: boxes.nestedPadding,
      snapshot: () => engine.viewSnapshot(),
      onToggle(groupId) {
        closedGroups = toggled(closedGroups, groupId)
        refresh()
      }
    }),
    createTreeControlLayer({
      id: 'page-buttons',
      traversal,
      snapshot: () => engine.snapshot(),
      collapsedNodeIds: () => closedNodes,
      onToggle(nodeId) {
        closedNodes = toggled(closedNodes, nodeId)
        refresh()
      }
    })
  ]
  for (const layer of layers) renderer.addLayer(layer)
  engine.mount(container)
  refresh()
  overview.style.borderColor = engine.getTheme().edge.stroke
  const minimap = installGraphExtension(
    engine,
    createMinimapPlugin({
      renderer,
      container: overview,
      compact: true,
      onViewportChange: ({ zoom }) => {
        overview.dataset.zoom = String(zoom)
      }
    })
  )
  return () => {
    minimap.dispose()
    engine.destroy()
  }
}
