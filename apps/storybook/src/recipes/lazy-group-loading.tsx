import { useEffect, useRef, useState } from 'react'
import {
  GraphStore,
  reconcileGraph,
  type GraphBatchOperation,
  type GraphBatchOptions,
  type GraphId,
  type NeighborLoaderOptions,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createLocalGroupLayoutController,
  type GraphViewGroup,
  type LocalGroupLayoutJob
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  type GraphRenderer
} from '@graphspotlight/renderer'

const root = 'billing-api'
const billing = { id: 'billing', label: 'Billing', nodeIds: [root] }
const initialGraph: RawGraph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: -120, y: -45 } },
    { id: root, label: 'Billing API', position: { x: 40, y: -45 } },
    { id: 'reports', label: 'Reports', position: { x: 0, y: 105 } }
  ],
  edges: [
    { id: 'gateway-billing', source: 'gateway', target: root },
    { id: 'gateway-reports', source: 'gateway', target: 'reports' }
  ]
}

type Phase =
  | 'collapsed'
  | 'loading'
  | 'error'
  | 'empty'
  | 'cancelled'
  | 'opened'
  | 'removed'

const messages: Record<Phase, string> = {
  collapsed: 'Billing group is collapsed.',
  loading: 'Loading billing members…',
  error: 'Could not open the billing group.',
  empty: 'No billing members were returned.',
  cancelled: 'Billing load cancelled.',
  opened: 'Billing group is open.',
  removed: 'Billing group removed.'
}

type Readout = ReturnType<ReturnType<typeof createLazyGroupRecipe>['read']>
type Opening = {
  readonly finished: Promise<void>
  readonly controller: AbortController
}
type PublishedReply = {
  readonly nodeIds: readonly GraphId[]
  readonly edges: NonNullable<RawGraph['edges']>
  readonly addedMembership: ReadonlySet<string>
  readonly ownedNodes: Set<string>
  readonly ownedEdges: Set<string>
  publishingAt?: number
}

const isBilling = ({ id }: GraphViewGroup) => id === billing.id

// Batch events summarize categories and IDs separately. The host already has
// the ordered operations, so keep them available during synchronous publication.
class BillingStore extends GraphStore {
  private readonly batches = new Map<number, readonly GraphBatchOperation[]>()

  operationsAt(version: number): readonly GraphBatchOperation[] {
    return this.batches.get(version) ?? []
  }

  override applyBatch(
    operations: readonly GraphBatchOperation[],
    options?: GraphBatchOptions
  ) {
    return this.publishOperations(operations, () =>
      super.applyBatch(operations, options)
    )
  }

  override removeNode(id: GraphId) {
    return this.publishOperations([{ type: 'remove-node', id }], () =>
      super.removeNode(id)
    )
  }

  private publishOperations<T>(
    operations: readonly GraphBatchOperation[],
    commit: () => T
  ): T {
    const version = this.getVersion() + 1
    this.batches.set(version, operations)
    try {
      return commit()
    } finally {
      this.batches.delete(version)
    }
  }
}

export function createLazyGroupRecipe(
  transport: NeighborLoaderOptions['transport'],
  publish: (state: Readout) => void,
  renderer?: GraphRenderer
) {
  const store = new BillingStore(initialGraph)
  const engine = createGraphEngine({
    store,
    ...(renderer === undefined ? {} : { renderer }),
    viewGroups: { groups: [billing], collapsedGroupIds: [billing.id] },
    viewport: createViewport({ center: { x: 20, y: 20 }, zoom: 0.8 }),
    interaction: { focusedNodeId: 'gateway' }
  })
  const local = createLocalGroupLayoutController(engine, {
    groups: [
      {
        groupId: billing.id,
        bounds: { minX: -15, minY: -125, maxX: 175, maxY: 80 }
      }
    ]
  })

  let phase: Phase = 'collapsed'
  let requests = 0
  let detail = ''
  let opening: Opening | undefined
  let placement: LocalGroupLayoutJob | undefined
  let reply: PublishedReply | undefined
  const grouping = () => engine.getViewConfiguration().grouping
  const group = () => grouping()?.groups.find(isBilling)

  function relinquishSource() {
    reply?.ownedNodes.clear()
    reply?.ownedEdges.clear()
  }

  const unsubscribe = [
    store.on('graph:loaded', relinquishSource),
    store.on('graph:cleared', relinquishSource),
    store.on('node:added', ({ nodeKey }) => reply?.ownedNodes.delete(nodeKey)),
    store.on('edge:added', ({ edgeKey }) => reply?.ownedEdges.delete(edgeKey)),
    store.on('graph:batch-applied', ({ version }) => {
      const current = reply
      if (!current) return
      const ownPublication = current.publishingAt === version
      for (const operation of store.operationsAt(version)) {
        if (operation.type === 'add-node') {
          const key = String(operation.node.id)
          if (ownPublication) current.ownedNodes.add(key)
          else current.ownedNodes.delete(key)
        }
        if (operation.type === 'add-edge' && operation.edge.id !== undefined) {
          const key = String(operation.edge.id)
          if (ownPublication) current.ownedEdges.add(key)
          else current.ownedEdges.delete(key)
        }
      }
    }),
    store.on('graph:changed', ({ version, reason }) => {
      const rootWasRemoved = store
        .operationsAt(version)
        .some(
          (operation) =>
            operation.type === 'remove-node' && String(operation.id) === root
        )
      if (
        (rootWasRemoved || reason === 'load' || reason === 'clear') &&
        (opening || reply)
      )
        invalidateReply()
    })
  ]

  function setMembership(
    edit: (nodeIds: readonly GraphId[]) => readonly GraphId[],
    collapse = false
  ) {
    const current = grouping()
    if (!current) return
    const result = engine.setViewGroups({
      ...current,
      ...(collapse
        ? {
            collapsedGroupIds: [
              ...new Set([...(current.collapsedGroupIds ?? []), billing.id])
            ]
          }
        : {}),
      groups: current.groups.map((entry) =>
        isBilling(entry)
          ? { ...entry, nodeIds: edit(entry.nodeIds ?? []) }
          : entry
      )
    })
    if (!result.ok) throw new Error('The view rejected the new membership.')
  }

  function matchesEdge({
    id,
    source,
    target,
    directed = true
  }: PublishedReply['edges'][number]) {
    const edge = id === undefined ? undefined : store.getEdge(id)
    return (
      edge?.sourceKey === String(source) &&
      edge.targetKey === String(target) &&
      edge.directed === directed
    )
  }

  function hasCurrentMembers() {
    if (!reply?.nodeIds.length || !store.getNode(root)) return false
    const membership = new Set(group()?.nodeIds?.map(String))
    return (
      reply.edges.every(matchesEdge) &&
      reply.nodeIds.every(
        (id) => store.getNode(id) && membership.has(String(id))
      )
    )
  }

  function publishReply(attempt: Opening, graph: RawGraph) {
    let published = false
    let staged: PublishedReply | undefined
    // Reconcile validates and plans the upsert first. Reserve membership before
    // the source batch so every observer sees arriving nodes inside Billing.
    reconcileGraph(
      {
        snapshot: () => store.snapshot(),
        getVersion: () => store.getVersion(),
        applyBatch(operations, options) {
          const version = store.getVersion()
          const nodeIds = graph.nodes
            .filter(({ id }) => String(id) !== root)
            .map(({ id }) => store.getNode(id)?.id ?? id)
          const existing = new Set(group()?.nodeIds?.map(String))
          const added = nodeIds.filter((id) => !existing.has(String(id)))
          const current: PublishedReply = {
            nodeIds,
            edges: graph.edges ?? [],
            addedMembership: new Set(added.map(String)),
            ownedNodes: new Set(),
            ownedEdges: new Set()
          }
          reply = staged = current
          if (nodeIds.length) setMembership((ids) => [...ids, ...added], true)
          if (opening !== attempt || !group() || version !== store.getVersion())
            return store.applyBatch([])

          current.publishingAt = version + 1
          try {
            const result = store.applyBatch(operations, options)
            published = true
            return result
          } finally {
            delete current.publishingAt
          }
        }
      },
      graph,
      { mode: 'upsert' }
    )
    if (!published) {
      // Membership publication can itself call host observers.
      if (staged && reply === staged) releaseReply()
      return 'cancelled'
    }
    return staged?.nodeIds.length ? 'ready' : 'empty'
  }

  function releaseReply(removeRoot = false) {
    const current = reply
    reply = undefined
    const ownedEdges = new Set(
      current?.edges.flatMap((edge) => {
        const key = String(edge.id)
        return current.ownedEdges.has(key) && matchesEdge(edge) ? [key] : []
      })
    )
    const otherMembers = new Set(
      grouping()
        ?.groups.filter((entry) => !isBilling(entry))
        .flatMap(({ nodeIds }) => (nodeIds ?? []).map(String))
    )
    // Pre-existing and reinserted records belong to the host. Respect nodes
    // the host has since bound into another group or connected with its edges.
    const nodes = [...(current?.ownedNodes ?? [])].filter(
      (id) =>
        store.getNode(id) &&
        !otherMembers.has(id) &&
        store.getIncidentEdges(id).every(({ key }) => ownedEdges.has(key))
    )
    if (removeRoot && store.getNode(root) && !otherMembers.has(root))
      nodes.push(root)
    store.applyBatch([
      ...[...ownedEdges].map((id) => ({ type: 'remove-edge' as const, id })),
      ...nodes.map((id) => ({ type: 'remove-node' as const, id }))
    ])
    if (!removeRoot && current?.addedMembership.size && group())
      setMembership((ids) =>
        ids.filter((id) => !current.addedMembership.has(String(id)))
      )
  }

  function read() {
    const { center, zoom } = engine.getViewport()
    const source = engine.snapshot()
    const view = engine.viewSnapshot()
    return {
      phase,
      detail,
      requests,
      camera: { center, zoom },
      focusedNodeId: engine.getInteractionState().focusedNodeId,
      sourceNodes: source.nodes.map(({ id, position }) => ({
        id,
        position
      })),
      sourceEdges: source.edges.map(({ id }) => id),
      visibleNodes: view.nodes.map(({ id }) => id),
      groups: view.groups?.map(({ id, collapsed, sourceNodeKeys }) => ({
        id,
        collapsed,
        sourceNodeKeys
      }))
    }
  }

  function report(next: Phase, message = '') {
    phase = next
    detail = message
    publish(read())
  }

  function open(): Promise<void> {
    if (opening) return opening.finished
    if (!group() || (phase === 'opened' && hasCurrentMembers()))
      return Promise.resolve()

    const attempt: Opening = {
      controller: new AbortController(),
      finished: Promise.resolve().then(() => finishOpening(attempt))
    }
    opening = attempt
    report('loading')
    return attempt.finished
  }

  function fetchReply(nodeId: GraphId, requestId: number, signal: AbortSignal) {
    return new Promise<RawGraph | undefined>((resolve, reject) => {
      const cancel = () => resolve(undefined)
      signal.addEventListener('abort', cancel, { once: true })
      Promise.resolve()
        .then(() => {
          signal.throwIfAborted()
          return transport({ nodeId, requestId, signal })
        })
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', cancel))
    })
  }

  async function finishOpening(attempt: Opening) {
    if (opening !== attempt) return
    try {
      if (!hasCurrentMembers()) {
        releaseReply()
        if (opening !== attempt) return
        const node = store.getNode(root)
        if (!node) {
          report('cancelled')
          return
        }
        const { signal } = attempt.controller
        const requestId = ++requests
        publish(read())
        signal.throwIfAborted()
        const graph = await fetchReply(node.id, requestId, signal)
        if (opening !== attempt || !graph) return
        if (!group()) {
          report('cancelled')
          return
        }
        const result = publishReply(attempt, graph)
        // Let source observers finish cancellation/removal before any expansion.
        await Promise.resolve()
        if (opening !== attempt) return
        if (result !== 'ready') {
          report(result)
          return
        }
      }

      if (!hasCurrentMembers()) {
        invalidateReply()
        return
      }
      const job = local.open(billing.id)
      if (opening !== attempt) {
        job.cancel()
        return
      }
      placement = job
      const result = await job.finished
      if (placement === job) placement = undefined
      if (opening !== attempt) return
      if (!hasCurrentMembers()) invalidateReply()
      else if (result.status === 'applied' || result.status === 'no-op')
        report('opened')
      else throw new Error(result.reason ?? result.status)
    } catch (error) {
      if (opening === attempt)
        report('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (opening === attempt) opening = undefined
    }
  }

  function stopOpening() {
    const attempt = opening
    opening = undefined
    attempt?.controller.abort()
    const job = placement
    placement = undefined
    job?.cancel()
  }

  function interrupt() {
    stopOpening()
    if (group()) local.close(billing.id)
  }

  function invalidateReply() {
    interrupt()
    releaseReply()
    report('cancelled')
  }

  return {
    engine,
    open,
    read,
    collapse() {
      if (!group()) return
      interrupt()
      report('collapsed')
    },
    cancel() {
      if (!opening) return
      interrupt()
      report('cancelled')
    },
    remove() {
      if (!group()) return
      interrupt()
      releaseReply(true)
      const configuration = grouping()
      const current = configuration?.groups.find(isBilling)
      if (!configuration || !current) return
      const result = engine.setViewGroups({
        ...configuration,
        groups: configuration.groups
          .filter((entry) => !isBilling(entry))
          .map((entry) => {
            const { parentId, ...child } = entry
            if (parentId !== billing.id) return entry
            return current.parentId === undefined
              ? child
              : { ...child, parentId: current.parentId }
          }),
        collapsedGroupIds:
          configuration.collapsedGroupIds?.filter((id) => id !== billing.id) ??
          []
      })
      if (!result.ok) {
        report('error', 'The view rejected the removal.')
        return
      }
      report('removed')
    },
    dispose() {
      stopOpening()
      unsubscribe.forEach((off) => off())
      local.dispose()
      engine.destroy()
    }
  }
}

function delayedMembers(
  outcome: string,
  signal: AbortSignal
): Promise<RawGraph> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      if (outcome === 'error') {
        reject(new Error('The demo request failed.'))
      } else {
        resolve({
          nodes:
            outcome === 'empty'
              ? []
              : [{ id: 'worker', label: 'Billing worker' }],
          edges:
            outcome === 'empty'
              ? []
              : [{ id: 'billing-worker', source: root, target: 'worker' }]
        })
      }
    }, 800)
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

function createRecipeRenderer(): GraphRenderer {
  const canvas = new CanvasGraphRenderer()
  // This recipe uses static Canvas rendering and does not request frame animation.
  return {
    mount: canvas.mount.bind(canvas),
    unmount: canvas.unmount.bind(canvas),
    destroy: canvas.destroy.bind(canvas),
    resize: canvas.resize.bind(canvas),
    render: canvas.render.bind(canvas),
    pick: canvas.pick.bind(canvas),
    setInvalidationHandler: canvas.setInvalidationHandler.bind(canvas)
  }
}

export function LazyGroupExample() {
  const canvas = useRef<HTMLDivElement>(null)
  const scenario = useRef<HTMLSelectElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const recipe = useRef<ReturnType<typeof createLazyGroupRecipe> | null>(null)
  const [state, publish] = useState<Readout>()

  useEffect(() => {
    const host = canvas.current!
    const example = createLazyGroupRecipe(
      ({ signal }) => {
        const select = scenario.current!
        const outcome = select.value
        select.value = 'members'
        return delayedMembers(outcome, signal)
      },
      publish,
      createRecipeRenderer()
    )
    example.engine.mount(host)
    recipe.current = example
    publish(example.read())
    return () => {
      recipe.current = null
      example.dispose()
    }
  }, [])

  const phase = state?.phase ?? 'collapsed'
  const loading = phase === 'loading'
  const removed = phase === 'removed'
  const retry = phase === 'error' || phase === 'empty' || phase === 'cancelled'
  return (
    <>
      <div className="catalog-controls">
        <label>
          Next response{' '}
          <select ref={scenario} disabled={loading || removed}>
            <option value="members">Return members</option>
            <option value="error">Fail once</option>
            <option value="empty">Return no members</option>
          </select>
        </label>
        {/* Keep the primary action mounted and focusable throughout retry. */}
        <button
          type="button"
          data-primary
          ref={openButton}
          disabled={removed}
          aria-disabled={phase === 'opened'}
          onClick={() => void recipe.current?.open()}
        >
          {retry ? 'Retry billing group' : 'Open billing group'}
        </button>
        <button
          type="button"
          disabled={removed}
          onClick={() => recipe.current?.collapse()}
        >
          Collapse billing group
        </button>
        <button
          type="button"
          disabled={!loading}
          onClick={() => {
            recipe.current?.cancel()
            openButton.current?.focus()
          }}
        >
          Cancel load
        </button>
        <button
          type="button"
          disabled={removed}
          onClick={() => {
            recipe.current?.remove()
            status.current?.focus()
          }}
        >
          Remove billing group
        </button>
      </div>
      <p ref={status} role="status" tabIndex={-1}>
        {messages[phase]} {state?.detail} Requests: {state?.requests ?? 0}.
      </p>
      {loading && <progress aria-label="Loading billing members" />}
      <div
        ref={canvas}
        className="catalog-preview catalog-canvas"
        style={{ minHeight: 280 }}
        role="region"
        aria-label="Billing dependency graph"
      />
      <details>
        <summary>Graph state</summary>
        <pre tabIndex={0}>{JSON.stringify(state, null, 2)}</pre>
      </details>
    </>
  )
}
