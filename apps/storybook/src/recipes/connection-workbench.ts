import {
  createDiagramTools,
  createEdgeEditing,
  createEditHistory,
  createPortAnchorResolver,
  createPortModel,
  validateConnection,
  type ConnectionCandidate,
  type ConnectionRules,
  type EdgeEditPlan,
  type PortDefinition
} from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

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
  const port = (
    endpoint: ConnectionCandidate['source'] | ConnectionCandidate['target']
  ) =>
    endpoint.port && {
      id: endpoint.port.id,
      side: endpoint.port.side,
      offset: endpoint.port.offset,
      direction: endpoint.port.direction,
      capacity: endpoint.port.maxConnections,
      label: endpoint.port.label
    }
  return {
    kind: candidate.kind,
    directed: candidate.directed,
    edge: candidate.edge?.id,
    movingEnd: candidate.end,
    source: {
      id: candidate.source.nodeId,
      label: candidate.source.node.label,
      port: port(candidate.source)
    },
    target: {
      id: candidate.target.nodeId,
      label: candidate.target.node.label,
      port: port(candidate.target)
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

export function mountConnectionWorkbench(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  const fromAttributes = createPortModel({ nodeAttribute: 'jacks' })
  const ports = createPortModel({
    sourceAttribute: 'fromJack',
    targetAttribute: 'toJack',
    bendsAttribute: 'routeBends',
    getPorts(node) {
      return node.id === 'gateway' ? sourcePorts : fromAttributes.getPorts(node)
    },
    getPortPosition(node, port) {
      if (node.id === 'gateway' && port.id === 'spare')
        return { x: node.position.x + node.radius, y: node.position.y + 12 }
      return undefined
    }
  })
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -125, y: 0 } },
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
  let verdict: unknown
  let latest: unknown
  let diagramEvent: unknown

  const rules: ConnectionRules = {
    ports,
    requirePorts: true,
    allowDuplicates: false,
    allowSelfLoops: false,
    isEdgeEditable: (edge) => edge.attributes.protected !== true,
    validate(candidate) {
      verdict = describeCandidate(candidate)
      return (
        candidate.target.node.id !== 'gateway' ||
        'The gateway only supplies these links.'
      )
    }
  }
  const diagram = createDiagramTools({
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
    },
    onCancel(event) {
      diagramEvent = { cancelledTool: event.kind, reason: event.reason }
      inspect()
    }
  })
  const diagramHandle = installGraphExtension(engine, diagram)
  const editing = createEdgeEditing({
    renderer,
    container: host,
    ports,
    history,
    id: 'service-connection-editor',
    installAnchors: false,
    showPorts: true,
    minimumHandleZoom: 0.4,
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
    onStateChange(state) {
      latest = state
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
      diagram: diagram
        .getHandles()
        .map(({ id, kind, itemType, index, point }) => ({
          id,
          kind,
          itemType,
          index,
          point
        })),
      diagramEvent,
      state: latest ?? editing.getState(),
      validation: verdict,
      result
    })
  }
  inspect()
  return {
    async connect(target: 'backup' | 'primary') {
      verdict = undefined
      const started = editing.startConnection({
        kind: 'create',
        from: { nodeId: 'gateway', portId: 'spare' }
      })
      if (!started.ok) {
        result = started
        inspect()
        return
      }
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
      result = describePlan(chosen.plan)
      const committed = await started.session.confirm()
      if (!committed.ok) result = committed
      inspect()
    },
    cancel() {
      const started = editing.startConnection({
        kind: 'create',
        from: { nodeId: 'gateway', portId: 'spare' }
      })
      if (started.ok) started.session.cancel('api')
    },
    readOnly() {
      const check = validateConnection(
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
      const check = validateConnection(
        engine.store,
        {
          kind: 'reconnect',
          edgeId: 'backup-connection',
          end: 'target',
          to: { nodeId: 'primary', portId: 'alternate' }
        },
        rules
      )
      result = check.ok
        ? describeCandidate(check.candidate)
        : { rejected: check.reason, message: check.message }
      inspect()
    },
    selectBackup() {
      engine.setInteractionState({ selectedNodeIds: ['backup'] })
      inspect()
    },
    openLabel() {
      diagram.editLabel('node', 'backup')
    },
    dispose() {
      editingHandle.dispose()
      diagramHandle.dispose()
      history.dispose()
      engine.destroy()
    }
  }
}
