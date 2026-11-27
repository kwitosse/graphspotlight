import { rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'

import { mergeConfig, type ResolvedConfig } from 'vite'
import base from './vite.config'

const examples = ['structural-layouts', 'team-lanes']
const root = fileURLToPath(new URL('./', import.meta.url))
let output: string

// Both pages use the same engine, renderer and structural layouts. Building
// them together shares those chunks and keeps the complete site within the
// receiver's 100 MiB limit (see node-visuals.vite.config.ts).
export default mergeConfig(base, {
  publicDir: false,
  plugins: [
    {
      name: 'structural-lane-example-output',
      configResolved(config: ResolvedConfig) {
        output = path.resolve(config.root, config.build.outDir)
      },
      async buildStart() {
        // Other vanilla examples already built into this directory must stay.
        for (const name of [...examples, '_structural-assets'])
          await rm(path.join(output, name), { recursive: true, force: true })
      }
    }
  ],
  build: {
    emptyOutDir: false,
    assetsDir: '_structural-assets',
    rollupOptions: {
      input: Object.fromEntries(
        examples.map((name) => [name, path.join(root, name, 'index.html')])
      )
    }
  }
})
