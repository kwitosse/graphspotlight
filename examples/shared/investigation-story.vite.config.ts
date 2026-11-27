import { fileURLToPath, URL } from 'node:url'
import { mergeConfig } from 'vite'
import base from '../vanilla/vite.config'
import { pruneUnreferencedLayoutWorkers } from '../../scripts/prune-basic-layout-workers.mjs'

// Same compiled-SDK contract as the other Vanilla demos. The story page uses
// no layout worker, so drop workers Vite discovered before tree shaking.
export default mergeConfig(base, {
  plugins: [
    pruneUnreferencedLayoutWorkers(
      fileURLToPath(new URL('../vanilla/investigation-story', import.meta.url))
    )
  ]
})
