import { createGraphStore } from '@graphspotlight/core'
import {
  LAYOUT_WORKER_PROTOCOL,
  WorkerLayout,
  createLayoutInputFromWorkerDto,
  createLayoutWorkerInput,
  isLayoutWorkerResponse,
  type LayoutOutputRequest,
  type LayoutWorkerCancelMessage,
  type LayoutWorkerEdgeDto,
  type LayoutWorkerFields,
  type LayoutWorkerInput,
  type LayoutWorkerInputOptions,
  type LayoutWorkerNodeDto,
  type LayoutWorkerPlainValue,
  type LayoutWorkerRequestMessage,
  type LayoutWorkerResponseMessage,
  type LayoutWorkerRunMessage,
  type LayoutWorkerScalar,
  type LayoutWorkerSnapshotDto,
  type WorkerLayoutOptions,
  type WorkerLayoutRequest,
  type WorkerLayoutTransport
} from '@graphspotlight/layouts'
import {
  BrowserWorkerForceLayoutTransport,
  BrowserWorkerLayoutTransport,
  createBrowserWorkerHierarchicalLayout,
  createBrowserWorkerIncrementalLayout,
  createBrowserWorkerLayout,
  type BrowserLayoutWorkerOwnership,
  type BrowserWorkerFactory,
  type BrowserWorkerForceLayoutOptions,
  type BrowserWorkerHierarchicalLayoutOptions,
  type BrowserWorkerIncrementalLayoutOptions,
  type BrowserWorkerLayout,
  type BrowserWorkerLayoutOptions,
  type BrowserWorkerLike
} from '@graphspotlight/layouts/browser'

const snapshot = createGraphStore({
  nodes: [
    { id: 'api', data: { team: 'Example team' }, position: { x: 0, y: 0 } },
    { id: 'audit' }
  ],
  edges: [{ id: 'logs', source: 'api', target: 'audit' }]
}).snapshot()

function createWorker(): Worker {
  return new Worker(new URL('./layout-wire-worker.ts', import.meta.url), {
    type: 'module'
  })
}

function nodeFields({ key }: { key: string }): LayoutWorkerFields {
  const group: LayoutWorkerScalar = key === 'api' ? 'primary' : 'added'
  return { group }
}
function edgeFields({ directed }: { directed: boolean }): LayoutWorkerFields {
  return { directed }
}

const options: LayoutWorkerPlainValue = { cellWidth: 120 }
const fieldOptions: LayoutWorkerInputOptions = {
  nodeFields,
  edgeFields,
  options
}
const output: LayoutOutputRequest = {
  edgeRoutes: 'ignore',
  labelPlacements: 'ignore'
}

function nodeDto({
  id,
  key,
  position,
  needsLayout,
  fields
}: LayoutWorkerNodeDto) {
  return { id, key, position, needsLayout, fields }
}

function edgeDto({
  id,
  key,
  source,
  target,
  sourceKey,
  targetKey,
  directed,
  fields,
  groups
}: LayoutWorkerEdgeDto) {
  return {
    id,
    key,
    source,
    target,
    sourceKey,
    targetKey,
    directed,
    fields,
    groups
  }
}

function dtoSummary({ version, view, nodes, edges }: LayoutWorkerSnapshotDto) {
  return { version, view, nodes: nodes.map(nodeDto), edges: edges.map(edgeDto) }
}

function receive(
  worker: BrowserWorkerLike,
  request: LayoutWorkerRunMessage,
  signal: AbortSignal,
  cancel?: LayoutWorkerCancelMessage
) {
  return new Promise<LayoutWorkerResponseMessage>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      finish()
      reject(signal.reason)
    }
    const timeout = setTimeout(() => {
      finish()
      reject(new Error('Worker report timed out.'))
    }, 3000)
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    worker.addEventListener('message', (event) => {
      if (
        !isLayoutWorkerResponse(event.data) ||
        event.data.runId !== request.runId
      )
        return
      finish()
      resolve(event.data)
    })
    worker.addEventListener('error', (error) => {
      finish()
      reject(new Error(error.message || 'Worker script failed.'))
    })
    const messages: LayoutWorkerRequestMessage[] = cancel
      ? [request, cancel]
      : [request]
    for (const message of messages) worker.postMessage(message)
  })
}

function reportReply(reply: LayoutWorkerResponseMessage) {
  switch (reply.type) {
    case 'result':
      return {
        protocol: reply.protocol,
        type: reply.type,
        runId: reply.runId,
        positions: reply.result.positions
      }
    case 'error':
      return {
        protocol: reply.protocol,
        type: reply.type,
        runId: reply.runId,
        message: reply.message
      }
    case 'cancelled':
      return { protocol: reply.protocol, type: reply.type, runId: reply.runId }
  }
}

export async function readWireExchange(
  cancelled: boolean,
  signal: AbortSignal,
  requireRoutes = false
) {
  const input: LayoutWorkerInput = createLayoutWorkerInput(
    snapshot,
    {
      output: requireRoutes ? { ...output, edgeRoutes: 'required' } : output,
      // An engine fills these in for layouts that can use them.
      fixedNodes: [{ id: 'api', key: 'api', position: { x: 0, y: 0 } }],
      labelSizes: [
        {
          id: 'logs',
          ownerType: 'edge',
          ownerId: 'logs',
          ownerKey: 'logs',
          size: { width: 40, height: 16 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 }
        }
      ]
    },
    fieldOptions
  )
  const request: LayoutWorkerRunMessage = {
    protocol: LAYOUT_WORKER_PROTOCOL,
    type: 'run',
    runId: 7,
    layoutName: cancelled ? 'retire' : 'grid',
    input
  }
  const cancel: LayoutWorkerCancelMessage | undefined = cancelled
    ? {
        protocol: LAYOUT_WORKER_PROTOCOL,
        type: 'cancel',
        runId: request.runId
      }
    : undefined
  const worker = createWorker()
  try {
    const reply = await receive(worker, request, signal, cancel)
    const reconstructed = createLayoutInputFromWorkerDto(input.snapshot)
    return {
      reply: reportReply(reply),
      invalidTagAccepted: isLayoutWorkerResponse({
        ...reply,
        protocol: 'other'
      }),
      passedToWorker: dtoSummary(input.snapshot),
      configured: input.options,
      output: input.output,
      pinned: input.fixedNodes,
      labelSizes: input.labelSizes,
      receivedNodeData: reconstructed.nodes.map((node) => node.data ?? null)
    }
  } finally {
    worker.terminate()
  }
}

export async function readUnreadableWorkerReply(signal: AbortSignal) {
  const worker = createWorker()
  const port: BrowserWorkerLike = worker
  let received = ''
  port.addEventListener('message', () => {
    received = 'message'
  })
  port.addEventListener('error', () => {
    received = 'error'
  })
  port.addEventListener('messageerror', (event) => {
    received = event.type
  })
  const transport = new BrowserWorkerForceLayoutTransport({
    workerFactory: () => port,
    timeoutMs: 2000
  })
  try {
    const result = transport.run({
      snapshot,
      runId: 13,
      layoutName: 'force',
      context: { signal }
    })
    worker.dispatchEvent(new MessageEvent('messageerror'))
    await result
    throw new Error('Expected the unreadable reply to reject layout.')
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return { received, rejection: error.message }
  } finally {
    transport.dispose()
  }
}

export async function readWorkerOwnership(
  shared: boolean,
  signal: AbortSignal
) {
  const ownership: BrowserLayoutWorkerOwnership = shared ? 'shared' : 'per-run'
  const configuration: BrowserWorkerLayoutOptions = {
    nodeFields,
    edgeFields,
    options,
    ownership,
    createWorker,
    name: 'service-grid',
    timeoutMs: 2500,
    nodeGeometry: 'ignored',
    capabilities: { groups: false, edgeRoutes: false },
    protectedNodeKeys: []
  }
  if (shared) {
    const layout: BrowserWorkerLayout = createBrowserWorkerLayout(configuration)
    try {
      const result = await layout.run(snapshot, { signal })
      return {
        ownership: layout.transport.ownership,
        workersAfterRun: layout.transport.workerCount,
        positions: result.positions
      }
    } finally {
      layout.dispose()
    }
  }
  const transport = new BrowserWorkerLayoutTransport(configuration)
  try {
    const request: WorkerLayoutRequest = {
      runId: 1,
      layoutName: 'service-grid',
      context: { signal },
      snapshot
    }
    const result = await transport.run(request)
    const cancelled = transport.run({
      ...request,
      runId: 2,
      layoutName: 'retire'
    })
    transport.cancel(2)
    const cancellation = await cancelled.then(
      () => 'unexpected success',
      (reason: unknown) => String(reason)
    )
    return {
      ownership: transport.ownership,
      capabilities: transport.capabilities,
      workersAfterRun: transport.workerCount,
      cancellation,
      positions: result.positions
    }
  } finally {
    transport.dispose()
  }
}

export async function runAdditionalWorkers(
  force: boolean,
  signal: AbortSignal
) {
  if (force) {
    const workerFactory: BrowserWorkerFactory = () =>
      new Worker(new URL('./layout-force-wire-worker.ts', import.meta.url), {
        type: 'module'
      })
    const opts: BrowserWorkerForceLayoutOptions = {
      workerFactory,
      name: 'application-force',
      iterations: 15,
      seed: 2
    }
    const transport = new BrowserWorkerForceLayoutTransport(opts)
    try {
      const result = await transport.run({
        snapshot,
        layoutName: opts.name ?? 'explicit-force',
        context: { signal },
        runId: 1
      })
      transport.cancel(1)
      return {
        capabilities: transport.capabilities,
        name: opts.name,
        positions: result.positions
      }
    } finally {
      transport.dispose()
    }
  }
  let created = 0
  const opts: BrowserWorkerIncrementalLayoutOptions = {
    createWorker: () => {
      created++
      return createWorker()
    },
    name: 'incrementally add audit',
    timeoutMs: 2500,
    fixedNodeKeys: ['api'],
    ownership: 'per-run'
  }
  const worker = createBrowserWorkerIncrementalLayout(opts)
  // Most apps leave out createWorker and use the Worker file of the package.
  const layered: BrowserWorkerHierarchicalLayoutOptions = {
    createWorker,
    name: 'hierarchy',
    timeoutMs: 2500,
    ownership: 'per-run',
    direction: 'LR',
    rankSpacing: 90
  }
  const hierarchy = createBrowserWorkerHierarchicalLayout(layered)
  try {
    const result = await worker.run(snapshot, { signal })
    const { positions } = await hierarchy.run(snapshot, { signal })
    return {
      name: worker.name,
      positions: result.positions,
      customIncrementalWorkers: created,
      hierarchy: { name: hierarchy.name, positions }
    }
  } finally {
    worker.dispose()
    hierarchy.dispose()
  }
}

export async function runOwnedLayout(signal: AbortSignal) {
  const native = new BrowserWorkerLayoutTransport({
    createWorker,
    ownership: 'shared',
    nodeGeometry: 'ignored',
    options
  })
  const cancelledRuns: number[] = []
  const transport: WorkerLayoutTransport = {
    run(request) {
      return native.run(request)
    },
    cancel(id) {
      cancelledRuns.push(id)
      native.cancel(id)
    },
    dispose() {
      native.dispose()
    }
  }
  const settings: WorkerLayoutOptions = {
    transport,
    name: 'retire',
    timeoutMs: 2500,
    capabilities: native.capabilities
  }
  const owned = new WorkerLayout(settings)
  let result: unknown
  try {
    const job = owned.run(snapshot, { signal })
    owned.cancel()
    const cancellation = await job.then(
      () => {
        throw new Error('Cancelled worker returned an unexpected result.')
      },
      (cause: unknown) =>
        cause instanceof Error ? cause.message : String(cause)
    )
    const applied = await owned.run(snapshot, { signal })
    result = {
      name: owned.name,
      capabilities: owned.capabilities,
      cancellation,
      cancelledRuns,
      positions: applied.positions
    }
  } finally {
    owned.dispose()
  }
  return { result, afterDispose: native.workerCount }
}
