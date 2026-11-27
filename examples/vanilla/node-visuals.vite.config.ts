import { cp, rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'

import { mergeConfig, type ResolvedConfig } from 'vite'
import base from './vite.config'

const examples = [
  'node-shapes',
  'custom-styles',
  'network-topology',
  'waterpipe',
  'temporal-infrastructure'
]
const root = fileURLToPath(new URL('./', import.meta.url))
let output: string

// These small visual examples share the same engine and renderer. Building them
// together keeps the complete site smaller (receiver limit: deploy/receive.py).
export default mergeConfig(base, {
  publicDir: false,
  plugins: [
    {
      name: 'node-visual-example-assets',
      configResolved(config: ResolvedConfig) {
        output = path.resolve(config.root, config.build.outDir)
      },
      async buildStart() {
        // Other vanilla examples already built into this directory must stay.
        for (const name of [...examples, '_node-visual-assets']) {
          await rm(path.join(output, name), { recursive: true, force: true })
        }
      },
      async closeBundle() {
        for (const name of ['node-shapes', 'network-topology']) {
          await cp(path.join(root, name, 'public'), path.join(output, name), {
            recursive: true
          })
        }
      }
    }
  ],
  build: {
    emptyOutDir: false,
    assetsDir: '_node-visual-assets',
    rollupOptions: {
      input: Object.fromEntries(
        examples.map((name) => [name, path.join(root, name, 'index.html')])
      )
    }
  }
})
