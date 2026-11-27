import { createAdoptionFixture, sha256Hex } from './fixture'
import type { AdoptionFixtureMetadata } from './fixture'

export type LibraryName = 'graphora' | 'sigma' | 'cytoscape' | 'control'

export interface LibraryInfo {
  readonly name: LibraryName
  readonly version: string
  readonly renderer: string
  /** Settings that differ from library defaults, stated for fairness review. */
  readonly settings: readonly string[]
}

export type Measurements = Record<string, number>

export interface UnavailableMeasurement {
  readonly metric: string
  readonly reason: string
}

export interface LibraryRun {
  readonly measurements: Measurements
  readonly details?: Record<string, unknown>
  readonly unavailable: readonly UnavailableMeasurement[]
  dispose(): void
}

export interface MeasureContext {
  readonly query: URLSearchParams
  readonly container: HTMLDivElement
  readonly nodeCount: number
  readonly layout: 'preset' | 'worker'
  /** Records the phase that is about to start, so aborts name it. */
  mark(phase: string): void
  /** Throws when the page budget is exhausted before the next phase. */
  checkBudget(): void
  remainingBudgetMs(): number
}

export interface AdoptionPageState {
  phase:
    | 'loading'
    | 'fixture-ready'
    | 'measuring'
    | 'measured'
    | 'disposed'
    | 'aborted'
    | 'failed'
  currentPhase?: string
  completedPhases: string[]
  library?: LibraryInfo
  fixture?: AdoptionFixtureMetadata & { sha256: string }
  fixtureTimings?: Measurements
  measurements?: Measurements
  details?: Record<string, unknown>
  unavailable?: readonly UnavailableMeasurement[]
  disposeMs?: number
  residualContainerChildren?: number
  error?: string
  start(): void
  dispose(): void
}

declare global {
  interface Window {
    __ADOPTION__?: AdoptionPageState
  }
}

export class BudgetExceededError extends Error {
  constructor(
    readonly phase: string,
    readonly budgetMs: number
  ) {
    super(`Budget of ${budgetMs} ms exhausted before phase ${phase}.`)
  }
}

/**
 * Runs one library measurement with the shared protocol: build the shared
 * fixture text, wait for the runner's heap baseline, measure, then wait for
 * the runner to request disposal.
 */
export function runAdoptionPage(
  library: LibraryInfo,
  measure: (text: string, context: MeasureContext) => Promise<LibraryRun>
): void {
  const container = document.querySelector<HTMLDivElement>('#graph')
  if (container === null) throw new Error('Missing #graph container.')
  const query = new URLSearchParams(location.search)
  const nodeCount = positiveInteger(query, 'nodes', 1000)
  const density = positiveNumber(query, 'density', 3)
  const shape = query.get('shape') === 'dense-hubs' ? 'dense-hubs' : 'clustered'
  const seed = nonnegativeInteger(query, 'seed', 20260910)
  const layout = query.get('layout') === 'worker' ? 'worker' : 'preset'
  const budgetMs = positiveInteger(query, 'budgetMs', 120_000)

  let releaseStart!: () => void
  const started = new Promise<void>((resolve) => (releaseStart = resolve))
  let run: LibraryRun | undefined
  // The fixture waits as UTF-8 bytes (ArrayBuffer memory outside the V8
  // heap), so the heap baseline does not depend on string placement.
  let bytes: Uint8Array<ArrayBuffer> | undefined

  const state: AdoptionPageState = {
    phase: 'loading',
    completedPhases: [],
    library,
    start: () => releaseStart(),
    dispose: () => {
      if (run === undefined) return
      const startedAt = performance.now()
      run.dispose()
      state.disposeMs = performance.now() - startedAt
      run = undefined
      bytes = undefined
      state.residualContainerChildren = container.childElementCount
      state.phase = 'disposed'
      container.dataset.phase = 'disposed'
    }
  }
  window.__ADOPTION__ = state
  const setPhase = (phase: AdoptionPageState['phase']): void => {
    state.phase = phase
    container.dataset.phase = phase
  }

  void (async () => {
    const prepared = await prepareFixture({
      nodeCount,
      density,
      shape,
      seed,
      positions: layout === 'preset'
    })
    state.fixture = prepared.metadata
    state.fixtureTimings = prepared.timings
    bytes = prepared.bytes
    setPhase('fixture-ready')
    await started
    setPhase('measuring')
    let measureStartedAt = performance.now()
    let currentPhase = 'start'
    const context: MeasureContext = {
      query,
      container,
      nodeCount,
      layout,
      mark(phase) {
        if (currentPhase !== 'start') state.completedPhases.push(currentPhase)
        currentPhase = phase
        state.currentPhase = phase
      },
      checkBudget() {
        if (performance.now() - measureStartedAt > budgetMs)
          throw new BudgetExceededError(currentPhase, budgetMs)
      },
      remainingBudgetMs() {
        return Math.max(0, budgetMs - (performance.now() - measureStartedAt))
      }
    }
    measureStartedAt = performance.now()
    // Decoded inline so no page variable keeps the string after dispose.
    run = await measure(new TextDecoder().decode(bytes), context)
    if (currentPhase !== 'start') state.completedPhases.push(currentPhase)
    state.currentPhase = undefined
    state.measurements = run.measurements
    state.details = run.details
    state.unavailable = run.unavailable
    setPhase('measured')
  })().catch((error: unknown) => {
    state.error = error instanceof Error ? error.message : String(error)
    setPhase(error instanceof BudgetExceededError ? 'aborted' : 'failed')
  })
}

async function prepareFixture(
  options: Parameters<typeof createAdoptionFixture>[0]
): Promise<{
  bytes: Uint8Array<ArrayBuffer>
  metadata: AdoptionFixtureMetadata & { sha256: string }
  timings: Measurements
}> {
  const startedAt = performance.now()
  const { text, metadata } = createAdoptionFixture(options)
  const fixtureGenerationAndSerializeMs = performance.now() - startedAt
  const bytes = new TextEncoder().encode(text)
  const hashStartedAt = performance.now()
  const sha256 = await sha256Hex(bytes)
  return {
    bytes,
    metadata: { ...metadata, sha256 },
    timings: {
      fixtureGenerationAndSerializeMs,
      hashMs: performance.now() - hashStartedAt
    }
  }
}

export function afterTwoAnimationFrames(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
}

export function timed<T>(callback: () => T): [T, number] {
  const startedAt = performance.now()
  const value = callback()
  return [value, performance.now() - startedAt]
}

function positiveInteger(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isInteger(value) || value <= 0)
    throw new RangeError(`${key} must be a positive integer.`)
  return value
}

function nonnegativeInteger(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isInteger(value) || value < 0)
    throw new RangeError(`${key} must be a nonnegative integer.`)
  return value
}

function positiveNumber(
  query: URLSearchParams,
  key: string,
  fallback: number
): number {
  const value = Number(query.get(key) ?? fallback)
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${key} must be positive.`)
  return value
}

export interface ViewportChangeTiming {
  /** Update until two animation frames have passed (JS-side boundary). */
  readonly boundaryMs: number
  /** Update until the library reported its first completed render. */
  readonly firstRenderMs: number
  /**
   * Update until the last library render before a quiet second. Captures
   * deferred full-detail redraws (e.g. after a cached viewport texture).
   */
  readonly settledMs: number
  readonly renders: number
}

const SETTLE_QUIET_MS = 1000

/**
 * Measures one viewport change against the library's own render-complete
 * event. `subscribe` registers a callback and returns its unsubscribe.
 */
export async function measureViewportChange(
  update: () => void,
  subscribe: (onRender: () => void) => () => void,
  context: MeasureContext
): Promise<ViewportChangeTiming> {
  const renderTimes: number[] = []
  let wake: (() => void) | undefined
  const unsubscribe = subscribe(() => {
    renderTimes.push(performance.now())
    wake?.()
  })
  try {
    const startedAt = performance.now()
    update()
    await afterTwoAnimationFrames()
    const boundaryMs = performance.now() - startedAt
    const deadline = startedAt + context.remainingBudgetMs()
    const waitForRender = (timeoutMs: number): Promise<void> =>
      new Promise((resolve) => {
        const timer = setTimeout(resolve, Math.max(0, timeoutMs))
        wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    while (renderTimes.length === 0 && performance.now() < deadline)
      await waitForRender(deadline - performance.now())
    if (renderTimes.length === 0) {
      context.checkBudget()
      throw new Error('Library reported no render after the viewport change.')
    }
    for (;;) {
      const count = renderTimes.length
      await waitForRender(SETTLE_QUIET_MS)
      if (renderTimes.length === count || performance.now() > deadline) break
    }
    return {
      boundaryMs,
      firstRenderMs: renderTimes[0] - startedAt,
      settledMs: renderTimes.at(-1)! - startedAt,
      renders: renderTimes.length
    }
  } finally {
    wake = undefined
    unsubscribe()
  }
}

export function recordViewportChange(
  measurements: Measurements,
  prefix: 'pan' | 'zoom',
  timing: ViewportChangeTiming
): void {
  measurements[`${prefix}BoundaryMs`] = timing.boundaryMs
  measurements[`${prefix}FirstRenderMs`] = timing.firstRenderMs
  measurements[`${prefix}SettledMs`] = timing.settledMs
  measurements[`${prefix}Renders`] = timing.renders
}
