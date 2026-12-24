import { createGraphStore } from '@graphspotlight/core'
import {
  createGraphEngine,
  isLayoutAbortError,
  type GraphEngineLayout
} from '@graphspotlight/engine'
import { createElkLayout } from '@graphspotlight/layout-elk'
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'
import {
  createForceLayout,
  createIncrementalLayout,
  createInitialLayout,
  createLayoutPipeline,
  createStableIncrementalLayout,
  createWorkerLayout,
  isLayoutAbortError as isLayoutAbortErrorFromLayouts
} from '@graphspotlight/layouts'
import {
  createBrowserWorkerForceLayout,
  createBrowserWorkerLayout
} from '@graphspotlight/layouts/browser'
import { describe, expect, it } from 'vitest'

const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 50, y: 0 } }
  ],
  edges: [{ source: 'a', target: 'b' }]
}
const snapshot = createGraphStore(graph).snapshot()
const never: GraphEngineLayout = {
  name: 'never',
  run: () => new Promise(() => {})
}
const abort = (reason: string) => ({ name: 'AbortError', reason })
const silentWorker = () => ({
  postMessage() {},
  terminate() {},
  addEventListener() {}
})

describe('stopped layout runs', () => {
  it.each([
    ['cancelled', (e: ReturnType<typeof start>) => e.job.cancel()],
    ['superseded', (e) => void e.engine.startLayout(never)],
    ['graph-changed', (e) => void e.engine.store.addNode({ id: 'c' })],
    [
      'view-changed',
      (e) =>
        void e.engine.setViewFilters([
          {
            id: 'only-a',
            kind: 'node-filter',
            predicate: (node) => node.id === 'a'
          }
        ])
    ],
    ['destroyed', (e) => e.engine.destroy()]
  ] as const)('says that an engine run was %s', async (reason, stop) => {
    const run = start()
    const settled = run.job.finished.catch((error: unknown) => error)
    stop(run)
    const error = await settled
    expect(error).toMatchObject(abort(reason))
    expect(error).toBeInstanceOf(Error)
    expect(isLayoutAbortError(error)).toBe(true)
    expect(isLayoutAbortErrorFromLayouts(error)).toBe(true)
    run.engine.destroy()
  })

  it('uses the same error for runLayout()', async () => {
    const engine = createGraphEngine({ graph, layout: never })
    const run = engine.runLayout()
    engine.cancelPositionWork()
    await expect(run).rejects.toMatchObject(abort('cancelled'))
    engine.destroy()
  })

  it.each([
    ['initial', () => createInitialLayout()],
    ['incremental', () => createIncrementalLayout()],
    ['stable incremental', () => createStableIncrementalLayout()],
    [
      'pipeline',
      () => createLayoutPipeline({ positions: { layout: createForceLayout() } })
    ],
    [
      'ELK',
      () => createElkLayout({ elk: { layout: () => new Promise(() => {}) } })
    ],
    ['WebGL', () => createWebGLForceLayout()],
    [
      'force with accessors',
      () => createForceLayout({ accessors: { linkDistance: () => 10 } })
    ],
    [
      'force worker',
      () => createBrowserWorkerForceLayout({ workerFactory: silentWorker })
    ],
    [
      'layout worker',
      () => createBrowserWorkerLayout({ createWorker: silentWorker })
    ]
  ])('uses it for an aborted signal: %s', async (_name, create) => {
    const run = (signal: AbortSignal) =>
      Promise.resolve().then(() => create().run(snapshot, { signal }))
    const error = await run(AbortSignal.abort()).catch((e: unknown) => e)
    expect(error).toMatchObject(abort('cancelled'))
    expect(isLayoutAbortError(error)).toBe(true)
  })

  it.each([
    ['incremental', () => createIncrementalLayout()],
    ['stable incremental', () => createStableIncrementalLayout()],
    [
      'force worker',
      () => createBrowserWorkerForceLayout({ workerFactory: silentWorker })
    ],
    [
      'layout worker',
      () => createBrowserWorkerLayout({ createWorker: silentWorker })
    ],
    [
      'worker with its own transport',
      () =>
        createWorkerLayout({
          transport: {
            run: () =>
              new Promise((resolve) =>
                setTimeout(() => resolve({ positions: [], bounds: null }), 5)
              )
          }
        })
    ]
  ])('tells a newer run from cancel(): %s', async (_name, create) => {
    const layout = create()
    const replaced = expect(
      Promise.resolve(layout.run(snapshot))
    ).rejects.toMatchObject(abort('superseded'))
    const cancelled = expect(
      Promise.resolve(layout.run(snapshot))
    ).rejects.toMatchObject(abort('cancelled'))
    await replaced
    layout.cancel()
    await cancelled
    layout.dispose()
  })

  it('returns the error that the application aborted with', async () => {
    const reason = new Error('Closed the dialog.')
    await expect(
      createWebGLForceLayout().run(snapshot, {
        signal: AbortSignal.abort(reason)
      })
    ).rejects.toBe(reason)
  })

  it('does not claim other errors', () => {
    expect(isLayoutAbortError(new Error('Layout run was cancelled.'))).toBe(
      false
    )
    expect(isLayoutAbortError(new DOMException('fetch', 'AbortError'))).toBe(
      false
    )
    expect(isLayoutAbortError(undefined)).toBe(false)
  })
})

function start() {
  const engine = createGraphEngine({ graph })
  return { engine, job: engine.startLayout(never) }
}
