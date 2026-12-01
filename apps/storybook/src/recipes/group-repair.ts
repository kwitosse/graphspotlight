import {
  createGraphEngine,
  createLocalGroupLayoutController,
  groupViewNodeId,
  LocalArtifactRepair,
  type GraphViewGroupSnapshot,
  type GraphViewPickResult,
  type GraphViewRefreshResult,
  type GraphViewState,
  type LocalGroupLayoutJob,
  type LocalGroupLayoutOptions,
  type LocalGroupLayoutState,
  type SourceViewNodeProvenance,
  type ViewEdgeProvenance,
  type ViewNodeProvenance
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export type RepairAction = 'open' | 'close' | 'repair' | 'cancel' | 'route'

const coreGroup = {
  id: 'billing',
  label: 'Billing',
  nodeIds: ['api', 'worker']
}
const backupGroup = {
  id: 'backup',
  label: 'Backup',
  parentId: 'billing',
  nodeIds: ['archive']
}
const options: LocalGroupLayoutOptions = {
  groups: [
    {
      groupId: 'billing',
      bounds: { minX: -300, minY: -160, maxX: 350, maxY: 200 },
      releaseNodeIds: ['worker']
    },
    { groupId: 'backup', bounds: { minX: 30, minY: 70, maxX: 220, maxY: 180 } }
  ],
  fixedNodeIds: ['api'],
  controlledNodeIds: ['upstream'],
  reopen: 'preserve-known',
  queueMs: 8,
  insertion: { maxLocalDisplacement: 100 }
}

function publicSourceNode(item: SourceViewNodeProvenance) {
  const { kind, visibleKey, sourceNodeKeys, sourceEdgeKeys } = item
  return { kind, visibleKey, sourceNodeKeys, sourceEdgeKeys }
}

function isSourceNode(
  item: ViewNodeProvenance | ViewEdgeProvenance
): item is SourceViewNodeProvenance {
  return item.kind === 'source' && item.sourceNodeKeys.length === 1
}

function provenance(item: ViewNodeProvenance | ViewEdgeProvenance) {
  if (isSourceNode(item)) return publicSourceNode(item)
  const { kind, visibleKey, sourceNodeKeys, sourceEdgeKeys } = item
  return { kind, visibleKey, sourceNodeKeys, sourceEdgeKeys }
}

function group({
  id,
  parentId,
  label,
  collapsed,
  sourceNodeKeys
}: GraphViewGroupSnapshot) {
  return { id, parentId, label, collapsed, sourceNodeKeys }
}

export function mountGroupRepair(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  class MeasuredCanvas extends CanvasGraphRenderer {
    view?: RenderSnapshot
    override render(snapshot: RenderSnapshot) {
      this.view = snapshot
      super.render(snapshot)
    }
  }
  const renderer = new MeasuredCanvas()
  let filterVersion = 0
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'api', label: 'Billing API', position: { x: 0, y: 0 } },
        { id: 'worker', label: 'Worker', position: { x: 160, y: 0 } },
        { id: 'upstream', label: 'Upstream', position: { x: -240, y: 0 } },
        { id: 'archive', label: 'Archive' },
        { id: 'retired', label: 'Retired' }
      ],
      edges: [{ id: 'ingress', source: 'upstream', target: 'api' }]
    },
    viewGroups: {
      groups: [coreGroup, backupGroup],
      collapsedGroupIds: ['billing', 'backup']
    },
    viewFilters: [
      {
        id: 'active-services',
        kind: 'node-filter',
        predicate: (item, context) => {
          filterVersion = context.sourceVersion
          return item.id !== 'retired'
        }
      }
    ]
  })
  engine.setSyntheticNodePositions([
    { id: groupViewNodeId('billing'), position: { x: 30, y: 40 } },
    { id: groupViewNodeId('backup'), position: { x: 80, y: 150 } }
  ])
  engine.mount(host)
  const local = createLocalGroupLayoutController(engine, options)
  const history: string[] = []
  const off = local.subscribe(({ status }) => history.push(status))
  const repair = new LocalArtifactRepair(
    () => {
      if (!renderer.view)
        throw new Error('Paint the active topology before repairing routes.')
      return renderer.view
    },
    { labels: { maxPlacementMs: 80 } }
  )

  function report(
    action: RepairAction | 'ready',
    result: LocalGroupLayoutState
  ) {
    const { status, groupIds, report, reason } = result
    engine.render()
    const fresh: GraphViewRefreshResult = engine.refreshView()
    const state: GraphViewState = engine.getViewState()
    const view =
      state.status === 'current' ? state.snapshot : state.lastCommittedSnapshot
    const anchor = view.nodes.find(
      ({ id }) => id === 'api' || id === groupViewNodeId('billing')
    )
    const picked: GraphViewPickResult | null = anchor?.position
      ? engine.pick(worldToScreen(engine.getViewport(), anchor.position))
      : null
    const selected =
      picked?.type === 'node' || picked?.type === 'edge'
        ? provenance(picked.provenance)
        : null
    const artifact = repair.getDiagnostics()
    publish({
      action,
      status,
      groupIds,
      reason,
      moved: report?.movedOldKeys,
      filterVersion,
      viewVersion: view.version,
      refreshed: fresh.ok,
      groups: view.groups?.map(group),
      nodeOrigin: view.provenance.nodes.map(provenance),
      edgeOrigin: view.provenance.edges.map(provenance),
      selected,
      positions: engine
        .snapshot()
        .nodes.map(({ id, position }) => ({ id, position })),
      history: history.slice(-10),
      routeRepair: artifact && {
        name: repair.name,
        measures: repair.capabilities.nodeGeometry,
        referenceZoom: artifact.referenceZoom,
        routes: engine.getLayoutArtifacts().edgeRoutes?.length,
        fallbackEdges: artifact.fallbackEdgeKeys
      }
    })
  }
  async function run(action: RepairAction) {
    if (action === 'close') {
      local.close('billing')
      report(action, local.getState())
      return
    }
    if (action === 'route') {
      engine.setLayoutGeometry(
        engine.createLayoutGeometry({
          measureLabels: () => ({ width: 60, height: 16 })
        })
      )
      engine.render()
      await engine.startLayout(repair, {
        output: { edgeRoutes: 'required', labelPlacements: 'required' }
      }).finished
      report(action, local.getState())
      return
    }
    let job: LocalGroupLayoutJob
    if (action === 'repair') {
      await local.open('billing').finished
      engine.updateNodeMeasurements(
        engine.viewSnapshot().nodes.map(({ id }) => ({
          id,
          width: id === 'api' ? 300 : 60,
          height: 40
        }))
      )
      job = local.repair('billing', ['api'])
    } else {
      job = local.open('billing')
      if (action === 'cancel') job.cancel()
    }
    const result = await job.finished
    report(action, result)
  }
  report('ready', local.getState())
  return {
    run,
    close() {
      off()
      local.dispose()
      engine.destroy()
    }
  }
}
