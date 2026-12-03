import { useEffect, useRef, useState } from 'react'
import {
  createNeighborLoader,
  type GraphEdge,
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
type Opening = { readonly finished: Promise<void>; reply?: RawGraph }
type CachedReply = {
  readonly nodeIds: readonly GraphId[]
  readonly edges: readonly GraphEdge[]
  readonly addedMembership: readonly GraphId[]
}

const isBilling = ({ id }: GraphViewGroup) => id === billing.id

export function createLazyGroupRecipe(
  transport: NeighborLoaderOptions['transport'],
  publish: (state: Readout) => void,
  renderer?: GraphRenderer
) {
  const engine = createGraphEngine({
    graph: initialGraph,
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
  let cached: CachedReply | undefined
  const { store } = engine
  const grouping = () => engine.getViewConfiguration().grouping
  const group = () => grouping()?.groups.find(isBilling)
  const loader = createNeighborLoader({
    store,
    async transport(context) {
      const owner = opening
      requests++
      publish(read())
      context.signal.throwIfAborted()
      const reply = await transport(context)
      if (owner && opening === owner && !context.signal.aborted)
        owner.reply = reply
      return reply
    }
  })

  let observedRoot = store.getNode(root)
  let replacedRoot = false
  const unwatch = store.onAny((event) => {
    // Direct and batched mutations publish different events. A remove/add
    // batch can finish with an existing root that has the original ID.
    if (
      event.type === 'graph:loaded' ||
      event.type === 'graph:cleared' ||
      (event.type === 'node:removed' && event.nodeKey === root) ||
      (event.type === 'graph:batch-applied' &&
        event.reasons.includes('node:remove') &&
        event.affectedNodeIds.includes(root) &&
        store.getNode(root) !== observedRoot)
    )
      replacedRoot = true
    if (event.type !== 'graph:changed') return
    observedRoot = store.getNode(root)
    if (!replacedRoot) return
    replacedRoot = false
    if (!opening && !cached) return

    interrupt()
    forgetMembers()
    report('cancelled')
  })

  function setMembership(
    edit: (nodeIds: readonly GraphId[]) => readonly GraphId[]
  ) {
    const current = grouping()
    if (!current) return
    const result = engine.setViewGroups({
      ...current,
      groups: current.groups.map((entry) =>
        isBilling(entry)
          ? { ...entry, nodeIds: edit(entry.nodeIds ?? []) }
          : entry
      )
    })
    if (!result.ok) throw new Error('The view rejected the new membership.')
  }

  function hasReplyData({ nodeIds, edges }: CachedReply) {
    return (
      nodeIds.every((id) => store.getNode(id)) &&
      edges.every(({ id, sourceKey, targetKey, directed }) => {
        const edge = store.getEdge(id)
        return (
          edge?.sourceKey === sourceKey &&
          edge.targetKey === targetKey &&
          edge.directed === directed
        )
      })
    )
  }

  function rememberMembers({ nodes, edges = [] }: RawGraph) {
    // Use the validated reply for membership and the live store for canonical
    // IDs. Upsert also reports untouched neighboring nodes as unchanged.
    const nodeIds: GraphId[] = []
    for (const { id } of nodes) {
      const node = store.getNode(id)
      if (!node) return 'cancelled'
      if (node.key !== root) nodeIds.push(node.id)
    }
    if (!nodeIds.length) return 'empty'
    const committedEdges: GraphEdge[] = []
    for (const { id, source, target, directed = true } of edges) {
      const edge = id === undefined ? undefined : store.getEdge(id)
      if (
        edge?.sourceKey !== String(source) ||
        edge.targetKey !== String(target) ||
        edge.directed !== directed
      )
        return 'cancelled'
      committedEdges.push(edge)
    }
    const current = group()?.nodeIds ?? []
    const present = new Set(current.map(String))
    const addedMembership = nodeIds.filter((id) => !present.has(String(id)))
    const reply = { nodeIds, edges: committedEdges, addedMembership }
    cached = reply
    try {
      if (addedMembership.length)
        setMembership((ids) => [...ids, ...addedMembership])
    } catch (error) {
      if (cached === reply) cached = undefined
      throw error
    }
    return 'ready'
  }

  function forgetMembers() {
    const added = cached?.addedMembership
    cached = undefined
    if (!added?.length || !group()) return
    const keys = new Set(added.map(String))
    setMembership((ids) => ids.filter((id) => !keys.has(String(id))))
  }

  function hasCurrentMembers() {
    if (!cached || !store.getNode(root)) return false
    const membership = new Set(group()?.nodeIds?.map(String))
    return (
      hasReplyData(cached) &&
      cached.nodeIds.every((id) => membership.has(String(id)))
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
      finished: Promise.resolve().then(() => finishOpening(attempt))
    }
    opening = attempt
    report('loading')
    return attempt.finished
  }

  async function finishOpening(attempt: Opening) {
    if (opening !== attempt) return
    try {
      if (!hasCurrentMembers()) {
        forgetMembers()
        if (opening !== attempt) return
        const result = await loader.load(root)
        if (opening !== attempt) return
        if (result.status === 'error') throw result.error
        if (result.status !== 'success' || !group()) {
          report('cancelled')
          return
        }
        const members = attempt.reply
          ? rememberMembers(attempt.reply)
          : 'cancelled'
        if (opening !== attempt) return
        if (members !== 'ready') {
          report(members)
          return
        }
      }

      // Placement stays under the same opening as the fetch, including when
      // the data was cached or the reply only updated existing members.
      if (opening !== attempt) return
      const job = local.open(billing.id)
      if (opening !== attempt) {
        job.cancel()
        return
      }
      placement = job
      const result = await job.finished
      if (placement === job) placement = undefined
      if (opening === attempt) {
        if (!hasCurrentMembers()) {
          interrupt()
          forgetMembers()
          report('cancelled')
          return
        }
        if (result.status !== 'applied' && result.status !== 'no-op')
          throw new Error(result.reason ?? result.status)
        report('opened')
      }
    } catch (error) {
      if (opening === attempt)
        report('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (opening === attempt) opening = undefined
    }
  }

  function stopOpening() {
    // Retire the host completion before cancelling either async operation.
    opening = undefined
    loader.cancel(root)
    const job = placement
    placement = undefined
    job?.cancel()
  }

  function interrupt() {
    stopOpening()
    if (group()) local.close(billing.id)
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
      stopOpening()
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
      cached = undefined
      store.applyBatch(
        (current.nodeIds ?? [])
          .filter((id) => store.getNode(id))
          .map((id) => ({ type: 'remove-node', id }))
      )
      report('removed')
    },
    dispose() {
      opening = undefined
      unwatch()
      loader.dispose()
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
