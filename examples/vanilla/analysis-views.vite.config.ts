import { rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'

import { mergeConfig, type ResolvedConfig } from 'vite'
import base from './vite.config'

const examples = ['investigations', 'what-if']
const root = fileURLToPath(new URL('./', import.meta.url))
let output: string

// Both analysis examples share engine, renderer and analytics. Building them
// together keeps the complete site within the receiver's 100 MiB limit.
export default mergeConfig(base, {
  publicDir: false,
  plugins: [
    {
      name: 'analysis-view-example-assets',
      configResolved(config: ResolvedConfig) {
        output = path.resolve(config.root, config.build.outDir)
      },
      async buildStart() {
        // Other vanilla examples already built into this directory must stay.
        for (const name of [...examples, '_analysis-view-assets']) {
          await rm(path.join(output, name), { recursive: true, force: true })
        }
      }
    }
  ],
  build: {
    emptyOutDir: false,
    assetsDir: '_analysis-view-assets',
    rollupOptions: {
      input: Object.fromEntries(
        examples.map((name) => [name, path.join(root, name, 'index.html')])
      )
    }
  }
})
