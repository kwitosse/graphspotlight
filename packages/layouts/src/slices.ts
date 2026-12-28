import { createLayoutAbortError } from './abort-error.js'

/** How long the work may keep the page busy before it lets others go first. */
const WORK_SLICE_MS = 10

/** Work that says after every short step that it can wait. */
export type Work<Result = void> = Generator<void, Result>

/** Runs the work, and lets the page do something else after every slice. */
export async function runInSlices<Result>(
  work: Work<Result>,
  signal: AbortSignal | undefined,
  cancelled: string
): Promise<Result> {
  let sliceEnd = performance.now() + WORK_SLICE_MS
  for (;;) {
    if (signal?.aborted) throw createLayoutAbortError(cancelled, 'cancelled')
    const step = work.next()
    if (step.done) return step.value
    if (performance.now() < sliceEnd) continue
    await nextTask()
    sliceEnd = performance.now() + WORK_SLICE_MS
  }
}

/** Runs the work without a break. */
export function runAtOnce<Result>(work: Work<Result>): Result {
  for (;;) {
    const step = work.next()
    if (step.done) return step.value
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
