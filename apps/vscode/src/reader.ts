import { Worker } from 'node:worker_threads'
import type { Read, Request } from './project'
import type { FromWorker } from './worker'

/** Finding the imports of the largest allowed project takes a few seconds. */
const LIMIT = 60_000

/**
 * Reads a project in a worker. A file that is made to keep the search for
 * imports busy would take hours, so the worker is stopped after a while. The
 * next request starts a new one.
 */
export class ProjectReader {
  #worker: Worker | undefined
  /** Why a worker ended. It holds for all of its open requests. */
  readonly #reasons = new WeakMap<Worker, string>()
  #count = 0

  constructor(
    private readonly file: string,
    private readonly root: string,
    private readonly limit = LIMIT
  ) {}

  read(
    request: Request,
    onProgress: (read: number, all: number) => void
  ): Promise<Read | null> {
    const worker = (this.#worker ??= this.#start())
    const id = ++this.#count
    return new Promise((done, fail) => {
      let timer: NodeJS.Timeout | undefined
      const end = () => {
        clearTimeout(timer)
        worker.off('message', listen)
        worker.off('exit', stopped)
      }
      const listen = (message: FromWorker) => {
        // The worker answers one request after the other. If it hangs in an
        // earlier one, that one stops it for all.
        if (message.id !== id) return
        if (message.type === 'progress')
          return onProgress(message.read, message.all)
        if (message.type === 'linking') {
          timer = setTimeout(
            () =>
              this.#stop(
                worker,
                'Finding the imports takes too long. One of the files may be generated or damaged.'
              ),
            this.limit
          )
          return
        }
        end()
        if (message.type === 'done') done(message.result)
        else fail(new Error(message.text))
      }
      const stopped = () => {
        end()
        fail(new Error(this.#reasons.get(worker) ?? 'Reading stopped.'))
      }
      worker.on('message', listen)
      worker.on('exit', stopped)
      worker.postMessage({ id, request })
    })
  }

  close() {
    if (this.#worker) this.#stop(this.#worker, 'The graph was closed.')
  }

  #start() {
    const worker = new Worker(this.file, { workerData: { root: this.root } })
    // Every open request adds listeners.
    worker.setMaxListeners(0)
    worker.on('error', (error) => this.#stop(worker, String(error)))
    return worker
  }

  #stop(worker: Worker, reason: string) {
    this.#reasons.set(worker, reason)
    if (this.#worker === worker) this.#worker = undefined
    void worker.terminate()
  }
}
