import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize
} from '@graphspotlight/core'
import {
  type LegacyRectangleResizeOptions,
  type LegacyDiagramToolsOptions,
  type DiagramToolsOptions,
  type DiagramToolKind,
  type RectangleResizeHandle,
  type RectangleResizeOptions,
  type ResizeCorner,
  createDiagramTools,
  createEdgeEditing,
  createEditHistory,
  createPortAnchorResolver,
  createPortModel,
  planReconnect,
  validateConnection,
  type ConnectionCandidate,
  type ConnectionRules,
  type ConnectionValidation,
  type ConnectionValidator,
  type EdgeConnectionFailure,
  type EdgeConnectionStart,
  type EdgeEditCommitResult,
  type EdgeEditingState,
  type EdgeEditPlan,
  type EdgeEditPlanResult,
  type PortDefinition
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

type ServiceData = { kind: 'gateway' | 'sink' }

const sourcePorts: readonly PortDefinition[] = [
  {
    id: 'uplink',
    side: 'right',
    offset: 0.3,
    direction: 'out',
    maxConnections: 2,
    label: 'Main uplink'
  },
  {
    id: 'spare',
    side: 'right',
    offset: 0.75,
    direction: 'out',
    maxConnections: 2,
    label: 'Spare uplink'
  }
]

function describeCandidate(candidate: ConnectionCandidate) {
  const port = (value: ConnectionCandidate['source']['port']) =>
    value && {
      id: value.id,
      side: value.side,
      offset: value.offset,
      direction: value.direction,
      capacity: value.maxConnections,
      label: value.label
    }
  return {
    kind: candidate.kind,
    directed: candidate.directed,
    edge: candidate.edge?.id,
    movingEnd: candidate.end,
    source: {
      id: candidate.source.nodeId,
      label: candidate.source.node.label,
      port: port(candidate.source.port)
    },
    target: {
      id: candidate.target.nodeId,
      label: candidate.target.node.label,
      port: port(candidate.target.port)
    }
  }
}

function describePlan(plan: EdgeEditPlan) {
  return {
    kind: plan.kind,
    baseVersion: plan.baseVersion,
    edgeIds: plan.edgeIds,
    changes: plan.operations.map(({ type }) => type),
    candidate: plan.candidate && describeCandidate(plan.candidate)
  }
}

function inspectEditingState(state: EdgeEditingState): EdgeEditingState {
  if (state.status === 'dragging') {
    return {
      status: state.status,
      gesture: state.gesture,
      edgeId: state.edgeId,
      end: state.end,
      fixed: state.fixed,
      pointer: state.pointer,
      target: state.target,
      validation: state.validation
    }
  }
  if (state.status === 'confirming') {
    return {
      status: state.status,
      gesture: state.gesture,
      edgeId: state.edgeId,
      end: state.end,
      fixed: state.fixed,
      pointer: state.pointer,
      target: state.target,
      validation: state.validation
    }
  }
  return state
}

export function mountConnectionWorkbench(
  host: HTMLElement,
  publish: (value: unknown) => void,
  legacyRectangle = false
) {
  const fromAttributes = createPortModel<ServiceData>({
    nodeAttribute: 'jacks'
  })
  const ports = createPortModel<ServiceData>({
    sourceAttribute: 'fromJack',
    targetAttribute: 'toJack',
    bendsAttribute: 'routeBends',
    getPorts(node) {
      return node.data?.kind === 'gateway'
        ? sourcePorts
        : fromAttributes.getPorts(node)
    },
    getPortPosition(node, port) {
      if (node.id === 'gateway' && port.id === 'spare')
        return { x: node.position.x + node.radius, y: node.position.y + 12 }
      return undefined
    }
  })
  const renderer = new CanvasGraphRenderer<ServiceData>()
  const engine = createGraphEngine<ServiceData>({
    renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          data: { kind: 'gateway' },
          position: { x: -125, y: 0 }
        },
        {
          id: 'primary',
          label: 'Primary',
          position: { x: 110, y: -55 },
          attributes: {
            jacks: [
              {
                id: 'in',
                direction: 'in',
                side: 'left',
                maxConnections: 1,
                label: 'Primary input'
              },
              {
                id: 'alternate',
                direction: 'in',
                side: 'top',
                maxConnections: 1,
                label: 'Alternate input'
              }
            ]
          }
        },
        {
          id: 'backup',
          label: 'Backup',
          position: { x: 110, y: 55 },
          attributes: {
            [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 80, height: 40 },
            jacks: [
              {
                id: 'in',
                direction: 'in',
                side: 'left',
                maxConnections: 1,
                label: 'Backup input'
              }
            ]
          }
        }
      ],
      edges: [
        {
          id: 'primary-link',
          source: 'gateway',
          target: 'primary',
          label: 'Production',
          attributes: { fromJack: 'uplink', toJack: 'in', protected: true }
        }
      ]
    },
    viewport: createViewport({ width: 430, height: 270 }),
    theme: {
      node: { shape: 'square', radius: 24, fill: '#dceafe', stroke: '#253a6a' },
      edge: { stroke: '#506487', strokeWidth: 3 }
    },
    edgeAnchors: createPortAnchorResolver(ports)
  })
  engine.mount(host)
  const history = createEditHistory(engine.store)
  let result: unknown
  let connectionAccepted: boolean | undefined
  let verdict: unknown
  const transitions: EdgeEditingState[] = []
  let diagramEvent: unknown

  const validate: ConnectionValidator<ServiceData> = (candidate) => {
    verdict = describeCandidate(candidate)
    return (
      candidate.source.node.data?.kind === 'gateway' ||
      'Only the gateway supplies these links.'
    )
  }
  const rules: ConnectionRules<ServiceData> = {
    ports,
    requirePorts: true,
    allowDuplicates: false,
    allowSelfLoops: false,
    isEdgeEditable: (edge) => edge.attributes.protected !== true,
    validate
  }
  const initial: EdgeConnectionStart = {
    kind: 'create',
    from: { nodeId: 'gateway', portId: 'spare' }
  }
  function rejected(failure: EdgeConnectionFailure) {
    const { ok, reason, message } = failure
    return { ok, reason, message }
  }
  const rectangleLimits = {
    minWidth: 40,
    maxWidth: 160,
    minHeight: 20,
    maxHeight: 80,
    aspectRatio: 'initial'
  } satisfies RectangleResizeOptions
  const { aspectRatio, ...nativeLimits } = rectangleLimits
  const legacyLimits: LegacyRectangleResizeOptions = {
    minWidth: nativeLimits.minWidth,
    maxWidth: nativeLimits.maxWidth,
    minHeight: nativeLimits.minHeight,
    maxHeight: nativeLimits.maxHeight,
    aspectRatio
  }
  const diagramOptions: Omit<
    DiagramToolsOptions<ServiceData>,
    'onCancel' | 'rectangles'
  > = {
    renderer,
    container: host,
    id: 'service-diagram-tools',
    ports,
    history,
    tools: { labels: true, bends: true, resize: true },
    minRadius: 14,
    maxRadius: 56,
    grid: () => 10,
    hitRadius: 12,
    onEdit({ kind, itemType, id }) {
      diagramEvent = { kind, itemType, id }
      inspect()
    }
  }
  const reportCancellation = (kind: DiagramToolKind, reason: string) => {
    diagramEvent = { cancelledTool: kind, reason }
    inspect()
  }
  const modernDiagram: DiagramToolsOptions<ServiceData> = {
    ...diagramOptions,
    rectangles: nativeLimits,
    onCancel(event) {
      reportCancellation(event.kind, event.reason)
    }
  }
  const legacyDiagram: LegacyDiagramToolsOptions<ServiceData> = {
    ...diagramOptions,
    resizeRectangles: legacyLimits,
    onCancel(event) {
      reportCancellation(event.kind, event.reason)
    }
  }
  const diagram = legacyRectangle
    ? { legacy: true as const, tools: createDiagramTools(legacyDiagram) }
    : { legacy: false as const, tools: createDiagramTools(modernDiagram) }
  const diagramHandle = installGraphExtension(engine, diagram.tools)
  const editing = createEdgeEditing({
    renderer,
    container: host,
    ports,
    history,
    id: 'service-connection-editor',
    installAnchors: false,
    showPorts: true,
    minimumHandleZoom: 0.4,
    gestures: { create: true, delete: true },
    handleRadius: 5,
    hitRadius: 12,
    snapRadius: 18,
    edgeAutoPan: { edgeZonePx: 24, speedPxPerSecond: 180 },
    allowDuplicates: rules.allowDuplicates,
    allowSelfLoops: rules.allowSelfLoops,
    requirePorts: rules.requirePorts,
    isEdgeEditable: rules.isEdgeEditable,
    validate: rules.validate,
    colors: {
      invalid: '#a33a45',
      valid: '#34694d',
      preview: '#4054ad',
      portIn: '#306374',
      portOut: '#934a25',
      portBoth: '#705baf'
    },
    newEdge({ source, target }) {
      return {
        id: 'backup-connection',
        label: 'Fallback service',
        data: { tier: 'backup' },
        directed: true,
        attributes: {
          owner: String(source.nodeId) + '→' + String(target.nodeId)
        }
      }
    },
    confirm: ({ operations }) =>
      operations.length > 0 &&
      !operations.some(({ type }) => type === 'remove-edge'),
    onStateChange(state) {
      transitions.push(inspectEditingState(state))
      if (transitions.length > 8) transitions.shift()
    },
    onEdit({ kind, plan, result: mutation }) {
      result = {
        committed: kind,
        plan: describePlan(plan),
        edges: mutation.affectedEdgeIds
      }
      inspect()
    },
    onCancel({ gesture, reason, message, rejection }) {
      result = { cancelled: gesture, reason, message, rejection }
      inspect()
    }
  })
  const editingHandle = installGraphExtension(engine, editing)

  function inspect() {
    engine.render()
    const backupSize = readAppNodeSize(
      engine.store.getNode('backup')!.attributes
    )
    publish({
      data: engine.store.getEdges().map((edge) => ({
        id: edge.id,
        label: edge.label,
        attributes: edge.attributes,
        assignments: ports.getEdgePorts(edge),
        bends: ports.getEdgeBends(edge)
      })),
      attributeNames: {
        source: ports.sourceAttribute,
        target: ports.targetAttribute,
        bends: ports.bendsAttribute
      },
      ports: editing
        .getPortHandles()
        .map(({ nodeId, nodeKey, portId, direction, point }) => ({
          nodeId,
          nodeKey,
          portId,
          direction,
          point
        })),
      backupSize: backupSize && {
        width: backupSize.width,
        height: backupSize.height
      },
      diagram: diagram.tools
        .getHandles()
        .map(({ id, kind, itemType, index, point, corner, resizeHandle }) => ({
          corner,
          resizeHandle,
          id,
          kind,
          itemType,
          index,
          point
        })),
      endpoints: editing
        .getEndpointHandles()
        .map(({ edgeId, end, point }) => ({ edgeId, end, point })),
      diagramEvent,
      state: editing.getState(),
      transitions,
      connectionAccepted,
      validation: verdict,
      result
    })
  }
  inspect()
  return {
    async connect(target: 'backup' | 'primary') {
      verdict = undefined
      const started = editing.startConnection(initial)
      if (!started.ok) {
        result = started
        inspect()
        return
      }
      connectionAccepted = started.ok
      const chosen = started.session.chooseTarget({
        nodeId: target,
        portId: 'in'
      })
      if (!chosen.ok) {
        started.session.cancel()
        result = { rejected: chosen.reason, message: chosen.message }
        inspect()
        return
      }
      result = { allowed: chosen.ok, ...describePlan(chosen.plan) }
      const committed = await started.session.confirm()
      if (!committed.ok) result = committed
      inspect()
    },
    cancel() {
      const started = editing.startConnection(initial)
      if (started.ok) started.session.cancel('api')
    },
    readOnly() {
      const check: ConnectionValidation<ServiceData> = validateConnection(
        engine.store,
        {
          kind: 'reconnect',
          edgeId: 'primary-link',
          end: 'target',
          to: { nodeId: 'backup', portId: 'in' }
        },
        rules
      )
      result = check.ok
        ? describeCandidate(check.candidate)
        : { rejected: check.reason, message: check.message }
      inspect()
    },
    previewReconnection() {
      const draft: EdgeConnectionStart = {
        kind: 'reconnect',
        edgeId: 'backup-connection',
        end: 'target'
      }
      const target = { nodeId: 'primary', portId: 'alternate' }
      const check = validateConnection(
        engine.store,
        { ...draft, to: target },
        rules
      )
      if (!check.ok) result = { rejected: check.reason, message: check.message }
      else {
        const attempt = editing.startConnection(draft)
        if (!attempt.ok) result = rejected(attempt)
        else {
          const planned = attempt.session.chooseTarget(target)
          attempt.session.cancel()
          result = planned.ok
            ? { allowed: check.ok, ...describeCandidate(check.candidate) }
            : { rejected: planned.reason, message: planned.message }
        }
      }
      inspect()
    },
    rejectConcurrentConnection() {
      const first = editing.startConnection(initial)
      if (!first.ok) return
      const later = editing.startConnection(initial)
      first.session.cancel()
      if (!later.ok) result = { concurrent: rejected(later) }
      inspect()
    },
    rejectStalePlan() {
      const planned: EdgeEditPlanResult<ServiceData> = planReconnect(
        engine.store,
        {
          edgeId: 'backup-connection',
          end: 'target',
          to: { nodeId: 'primary', portId: 'alternate' }
        },
        rules
      )
      if (!planned.ok) {
        result = { rejected: planned.reason, message: planned.message }
      } else {
        engine.store.updateNodeData('backup', { kind: 'sink' })
        const committed: EdgeEditCommitResult = history.commit(planned.plan)
        result = committed.ok
          ? { committed: committed.result.ok }
          : { rejected: committed.reason, message: committed.message }
      }
      inspect()
    },
    cancelDiagramEdit() {
      const cancelled = diagram.tools.cancel()
      result = { cancelledLabel: cancelled }
      inspect()
    },
    async tryDeletingProtectedLink() {
      engine.setInteractionState({ selectedEdgeIds: ['primary-link'] })
      const rejected = await editing.deleteEdges(['primary-link'])
      if (!rejected.ok)
        result = { deleted: rejected.ok, reason: rejected.reason }
      inspect()
    },
    async declineDeletion() {
      const decision = await editing.deleteEdges(['backup-connection'])
      if (!decision.ok && !('message' in decision))
        result = { deleted: decision.ok, reason: decision.reason }
      inspect()
    },
    selectBackupLink() {
      engine.setInteractionState({ selectedEdgeIds: ['backup-connection'] })
      inspect()
    },
    selectBackup() {
      engine.setInteractionState({ selectedNodeIds: ['backup'] })
      inspect()
    },
    resizeBackup(corner: ResizeCorner = 'se') {
      if (diagram.legacy) {
        const node = engine.store.getNode('backup')
        const size = node && readAppNodeSize(node.attributes)
        const handle: RectangleResizeHandle = 'south-east'
        if (size)
          diagram.tools.resizeRectangle('backup', handle, {
            x: 120 - size.width,
            y: 60 - size.height
          })
      } else
        diagram.tools.resizeRectangle(
          'backup',
          { width: 120, height: 60 },
          corner
        )
      inspect()
    },
    openLabel() {
      diagram.tools.editLabel('node', 'backup')
    },
    dispose() {
      editingHandle.dispose()
      diagramHandle.dispose()
      history.dispose()
      engine.destroy()
    }
  }
}
