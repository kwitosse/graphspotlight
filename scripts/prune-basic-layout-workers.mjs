import { Buffer } from 'node:buffer'
import path from 'node:path'

const layoutWorker =
  /^assets\/(?:force|simulation|incremental)-worker-[\w-]+\.js$/

export function pruneUnreferencedLayoutWorkers(...demoRoots) {
  const included = new Set(demoRoots.map((root) => path.resolve(root)))
  let enabled = false
  return {
    name: 'graphora-prune-unreferenced-layout-workers',
    apply: 'build',
    configResolved({ root }) {
      enabled = included.has(path.resolve(root))
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!enabled) return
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
