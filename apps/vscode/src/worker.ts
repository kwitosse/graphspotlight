import { parentPort, workerData } from 'node:worker_threads'
import { createReader, type Read, type Request } from './project'

export type FromWorker =
  | { id: number; type: 'progress'; read: number; all: number }
  /** All files are read. What follows only computes. */
  | { id: number; type: 'linking' }
  | { id: number; type: 'done'; result: Read | null }
  | { id: number; type: 'failed'; text: string }

// Reading thousands of files here keeps the editor quick.
const read = createReader((workerData as { root: string }).root)
const send = (message: FromWorker) => parentPort!.postMessage(message)

let last: Promise<void> = Promise.resolve()
parentPort!.on(
  'message',
  ({ id, request }: { id: number; request: Request }) => {
    last = last.then(() =>
      read(
        request,
        (done, all) => send({ id, type: 'progress', read: done, all }),
        () => send({ id, type: 'linking' })
      ).then(
        (result) => send({ id, type: 'done', result }),
        (error: unknown) => send({ id, type: 'failed', text: String(error) })
      )
    )
  }
)
