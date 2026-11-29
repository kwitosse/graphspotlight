import {
  createGraphDiagnostics,
  createGraphEngine,
  GraphStyleEvaluationError,
  type GraphEngineLifecycleEvent
} from '@graphspotlight/engine'
import type { LayoutResult } from '@graphspotlight/layouts'
import { createCanvasImageCache } from '@graphspotlight/renderer'

const PRIVATE = 'PRIVATE-SENTINEL-token-user:password@invalid'
const unavailable = 'unavailable' as const
export interface ReproductionOptions {
  record?: boolean
  engineVersion?: string
  revision?: string
  runtime?: 'node' | 'browser'
  now?: () => number
}
type Terminal = {
  status: 'completed' | 'stale' | 'superseded' | 'cancelled' | 'failed'
  reason: string
  sourceVersion: number
}
function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Synthetic reproduction assertion failed.')
}
function terminal(event: GraphEngineLifecycleEvent): Terminal | undefined {
  switch (event.type) {
    case 'layout:completed':
      return {
        status: 'completed',
        reason: unavailable,
        sourceVersion: event.snapshotVersion
      }
    case 'layout:stale':
      return {
        status: 'stale',
        reason: event.reason,
        sourceVersion: event.snapshotVersion
      }
    case 'layout:cancelled':
      return {
        status: event.reason === 'superseded' ? 'superseded' : 'cancelled',
        reason: event.reason,
        sourceVersion: event.snapshotVersion
      }
    case 'layout:error':
      return {
        status: 'failed',
        reason: unavailable,
        sourceVersion: event.snapshotVersion
      }
  }
}

/** App-owned synthetic support recipe. No global observation or transmission. */
export async function runSupportReproduction(
  options: ReproductionOptions = {}
) {
  const engine = createGraphEngine({
    graph: {
      nodes: [{ id: PRIVATE, label: PRIVATE, data: { credential: PRIVATE } }]
    }
  })
  const diagnostics = createGraphDiagnostics(engine, {
    enabled: options.record === true,
    maxEntries: 16,
    now: options.now
  })
  const scenarios: {
    scenario: string
    terminal: Terminal
    settled: 'resolved' | 'rejected'
  }[] = []
  const latePositions = [
    { id: PRIVATE, key: `string:${PRIVATE}`, position: { x: 999, y: 999 } }
  ]
  const complete = {
    name: PRIVATE,
    run: () => ({ positions: [], bounds: null })
  }
  try {
    for (const scenario of [
      'completed',
      'stale',
      'superseded',
      'cancelled',
      'failed'
    ] as const) {
      let resolve!: (result: LayoutResult) => void
      let reject!: (error: unknown) => void
      const pending = new Promise<LayoutResult>((ok, fail) => {
        resolve = ok
        reject = fail
      })
      const events = new Map<number, Terminal>()
      const unsubscribe = engine.onAnyLifecycle((event) => {
        const summary = terminal(event)
        if (summary && 'runId' in event) events.set(event.runId, summary)
      })
      try {
        const handle = engine.startLayout(
          scenario === 'completed'
            ? complete
            : { name: PRIVATE, run: () => pending }
        )
        // Attach rejection handling before any cancellation or failure trigger.
        const settlement = handle.finished.then(
          () => 'resolved' as const,
          () => 'rejected' as const
        )
        let replacement: ReturnType<typeof engine.startLayout> | undefined
        if (scenario === 'stale')
          engine.store.addNode({ id: 'synthetic-added' })
        if (scenario === 'superseded')
          replacement = engine.startLayout(complete)
        if (scenario === 'cancelled') handle.cancel()
        if (scenario === 'failed') reject(new Error(PRIVATE))
        const settled = await settlement
        if (replacement) {
          await replacement.finished
          check(events.get(replacement.runId)?.status === 'completed')
        }
        const observed = events.get(handle.runId)
        if (observed?.status !== scenario)
          throw new Error(`Terminal mismatch: ${scenario}/${observed?.status}`)
        check(settled === (scenario === 'completed' ? 'resolved' : 'rejected'))
        check(engine.getDiagnostics().runtime.activeLayouts === 0)
        if (scenario !== 'completed' && scenario !== 'failed') {
          const version = engine.snapshot().version
          resolve({ positions: latePositions, bounds: null })
          await pending
          await Promise.resolve()
          check(engine.snapshot().version === version)
        }
        scenarios.push({ scenario, terminal: observed, settled })
      } finally {
        unsubscribe()
        events.clear()
      }
    }
    let style: 'style' | 'unavailable' = unavailable
    try {
      engine.setStyleRules({
        nodes: [
          {
            id: PRIVATE,
            appearance: () => {
              throw new Error(PRIVATE)
            }
          }
        ]
      })
    } catch (error) {
      if (error instanceof GraphStyleEvaluationError) style = 'style'
    }
    check(style === 'style')
    const cache = createCanvasImageCache({
      maxEntries: 1,
      load: async () => {
        throw new Error(PRIVATE)
      }
    })
    const asset = await (async () => {
      try {
        const image = cache.acquire(`https://${PRIVATE}/image`)
        try {
          const classification = await new Promise<'asset'>((resolve) => {
            const unsubscribe = image.subscribe((state) => {
              if (state.status === 'error') {
                unsubscribe()
                resolve('asset')
              }
            })
          })
          check(image.getState().status === 'error')
          return classification
        } finally {
          image.dispose()
        }
      } finally {
        cache.dispose()
      }
    })()
    check(asset === 'asset')
    const packet = {
      schema: 'graphora-support-reproduction/v1',
      environment: {
        runtime:
          options.runtime === 'node' || options.runtime === 'browser'
            ? options.runtime
            : unavailable,
        engineVersion:
          typeof options.engineVersion === 'string' &&
          /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(options.engineVersion) &&
          options.engineVersion.length <= 64
            ? options.engineVersion
            : unavailable,
        revision:
          typeof options.revision === 'string' &&
          /^[a-f0-9]{40}$/.test(options.revision)
            ? options.revision
            : unavailable,
        metadataSource: 'application-supplied',
        browser: unavailable,
        os: unavailable
      },
      capabilities: {
        exercised: [
          'layout-handle',
          'layout-lifecycle',
          'scalar-diagnostics',
          'style-error-boundary',
          'injected-asset-loader'
        ],
        activeJobMetadata: unavailable,
        arbitraryErrorPhase: unavailable,
        layoutInternalErrorPhase: unavailable,
        physicalPaint: unavailable,
        network: 'not-used',
        renderer: 'not-mounted'
      },
      scenarios,
      phases: {
        style,
        asset,
        layout: scenarios.some((row) => row.terminal.status === 'failed')
          ? 'layout'
          : unavailable,
        unknown: unavailable
      },
      diagnostics: diagnostics.snapshot()
    }
    check(!JSON.stringify(packet).includes(PRIVATE))
    return packet
  } finally {
    diagnostics.dispose()
    engine.destroy()
  }
}
