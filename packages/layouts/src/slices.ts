import { createLayoutAbortError } from './abort-error.js'

/** How long the work may keep the page busy before it lets others go first. */
const WORK_SLICE_MS = 10

/**
 * When the running work should let others go first. A pause passes through all
 * the functions around it, so the work asks `isDue` before each one.
 */
let sliceEnd = Infinity

/** Whether the work has kept the page busy for long enough. */
export const isDue = (): boolean =>
  sliceEnd !== Infinity && performance.now() >= sliceEnd

/** Work that pauses after a short step when `isDue` says so. */
export type Work<Result = void> = Generator<void, Result>

/** Runs the work, and lets the page do something else after every slice. */
export async function runInSlices<Result>(
  work: Work<Result>,
  signal: AbortSignal | undefined,
  cancelled: string
): Promise<Result> {
  let end = performance.now() + WORK_SLICE_MS
  for (;;) {
    if (signal?.aborted) throw createLayoutAbortError(cancelled, 'cancelled')
    const step = runUntil(end, work)
    if (step.done) return step.value
    // Some work also pauses without asking.
    if (performance.now() < end) continue
    await nextTask()
    end = performance.now() + WORK_SLICE_MS
  }
}

/** Runs the work without a break. */
export function runAtOnce<Result>(work: Work<Result>): Result {
  for (;;) {
    const step = runUntil(Infinity, work)
    if (step.done) return step.value
  }
}

/** Work can start other work, so the end of its own slice comes back. */
function runUntil<Result>(
  end: number,
  work: Work<Result>
): IteratorResult<void, Result> {
  const outer = sliceEnd
  sliceEnd = end
  try {
    return work.next()
  } finally {
    sliceEnd = outer
  }
}

/** Browsers slow timers down in background tabs, but not messages. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}
