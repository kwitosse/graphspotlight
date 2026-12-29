import type { createMap, RepoMap } from './map'

/** A thousand files take less than a second, also on slow devices a few. */
const LIMIT = 20_000

export class SlowMapError extends Error {}

/**
 * Builds the map in a worker, so that the page stays usable. Files of strangers
 * can be made to keep the search for imports busy for hours. Then the worker is
 * stopped.
 */
export function buildMap(
  input: Parameters<typeof createMap>,
  signal: AbortSignal,
  limit = LIMIT
): Promise<RepoMap> {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./map-worker.ts', import.meta.url), {
      type: 'module'
    })
    const end = (finish: () => void) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker.terminate()
      finish()
    }
    const cancel = () => end(() => fail(signal.reason as Error))
    const timer = setTimeout(() => end(() => fail(new SlowMapError())), limit)
    signal.addEventListener('abort', cancel)
    worker.onmessage = ({ data }: MessageEvent<RepoMap>) =>
      end(() => done(data))
    worker.onerror = ({ message }) => end(() => fail(new Error(message)))
    worker.postMessage(input)
  })
}
