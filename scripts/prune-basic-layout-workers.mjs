import { Buffer } from 'node:buffer'
import path from 'node:path'

const layoutWorker = /^assets\/(?:force|simulation)-worker-[\w-]+\.js$/

export function pruneBasicLayoutWorkers(basicRoot) {
  let isBasic = false
  return {
    name: 'graphora-prune-basic-layout-workers',
    apply: 'build',
    configResolved({ root }) {
      isBasic = path.resolve(root) === path.resolve(basicRoot)
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!isBasic) return
        const outputs = Object.values(bundle)
        for (const worker of outputs) {
          if (worker.type !== 'asset' || !layoutWorker.test(worker.fileName))
            continue

          // Vite emits workers it discovered before tree shaking. Check the
          // final outputs for the generated basename before dropping an asset.
          const basename = path.posix.basename(worker.fileName)
          const referenced = outputs.some((output) => {
            if (output === worker) return false
            const content =
              output.type === 'chunk' ? output.code : output.source
            return (
              typeof content === 'string' ? content : Buffer.from(content)
            ).includes(basename)
          })
          if (!referenced) delete bundle[worker.fileName]
        }
      }
    }
  }
}
