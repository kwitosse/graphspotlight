import { useEffect, useRef, useState } from 'react'
import {
  createNeighborLoader,
  type NeighborLoaderOptions,
  type RawGraph
} from '@graphspotlight/core'
import {
  createGraphEngine,
  createLocalGroupLayoutController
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

export function createLazyGroupRecipe(
  transport: NeighborLoaderOptions['transport'],
  publish: (state: Readout) => void,
  renderer?: GraphRenderer
) {
  const engine = createGraphEngine({
    graph: initialGraph,
    renderer,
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
  let opening: Promise<void> | undefined
  const group = () =>
    engine
      .getViewConfiguration()
      .grouping?.groups.find(({ id }) => id === billing.id)
  const place = async () => {
    const result = await local.open(billing.id).finished
    if (result.status !== 'applied' && result.status !== 'no-op')
      throw new Error(result.reason ?? result.status)
  }
  const loader = createNeighborLoader({
    store: engine.store,
    transport(context) {
      requests++
      publish(read())
      return transport(context)
    },
    async place({ addedNodeIds }) {
      // Register the source IDs while the group is still collapsed. The SDK
      // derives the visible representative and places only unknown members.
      const result = engine.setViewGroups({
        groups: [{ ...billing, nodeIds: [root, ...addedNodeIds] }],
        collapsedGroupIds: [billing.id]
      })
      if (!result.ok) throw new Error('The view rejected the new membership.')
      await place()
    }
  })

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
    if (opening) return opening
    const current = group()
    if (!current || phase === 'opened') return Promise.resolve()

    const attempt = Promise.resolve().then(async () => {
      if (opening !== attempt) return
      try {
        // Reopening cached members uses the same scoped layout without a fetch.
        if ((current.nodeIds?.length ?? 0) > 1) {
          await place()
          if (opening === attempt) report('opened')
          return
        }
        // load() also deduplicates by source root. A completed error or empty
        // result can be loaded again without superseding an active request.
        const result = await loader.load(root)
        if (opening !== attempt) return
        if (result.status === 'success') {
          report(result.result?.addedNodeIds.length ? 'opened' : 'empty')
        } else if (result.status === 'error') {
          throw result.error
        } else {
          report('cancelled')
        }
      } catch (error) {
        if (opening === attempt)
          report(
            'error',
            error instanceof Error ? error.message : String(error)
          )
      } finally {
        if (opening === attempt) opening = undefined
      }
    })
    opening = attempt
    report('loading')
    return attempt
  }

  function interrupt() {
    // Retire the host completion before cancelling either async operation.
    opening = undefined
    loader.cancel(root)
    local.close(billing.id)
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
      const current = group()
      if (!current) return
      interrupt()
      engine.setViewGroups(undefined)
      engine.store.applyBatch(
        (current.nodeIds ?? []).map((id) => ({ type: 'remove-node', id }))
      )
      report('removed')
    },
    dispose() {
      opening = undefined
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

export function LazyGroupExample() {
  const canvas = useRef<HTMLDivElement>(null)
  const scenario = useRef<HTMLSelectElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const recipe = useRef<ReturnType<typeof createLazyGroupRecipe>>()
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
      new CanvasGraphRenderer()
    )
    example.engine.mount(host)
    recipe.current = example
    publish(example.read())
    return () => {
      recipe.current = undefined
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
