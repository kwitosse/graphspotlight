import { existsSync } from 'node:fs'
import { cp, rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'

import { mergeConfig, type ResolvedConfig } from 'vite'
import base from './vite.config'

const examples = [
  'basic',
  'batch-mutations',
  'bounded-traversal',
  'centrality-comparison',
  'clustering',
  'composable-filters',
  'csv-import',
  'custom-styles',
  'data-roundtrip',
  'edge-bundling',
  'edge-editing',
  'elk-layout',
  'expand-collapse',
  'exploration',
  'force-layout',
  'gexf',
  'graphml',
  'grid-layout',
  'hop-rings',
  'image-export',
  'integration-inspector',
  'interaction',
  'investigations',
  'layers',
  'layout-geometry',
  'layout-lab',
  'network-topology',
  'node-shapes',
  'obstacle-routing',
  'spatial',
  'structural-layouts',
  'subtree-packing',
  'team-lanes',
  'temporal-infrastructure',
  'version-comparison',
  'visual-recipes',
  'waterpipe',
  'what-if'
]
const assets = '_shared'
const elkNotice = 'third-party/elkjs-0.12.1'
const root = fileURLToPath(new URL('./', import.meta.url))
let output: string

// These pages use the same packages. Building them together keeps one copy of
// the library on the site instead of one per page (scripts/site-budget.mjs).
// To work on a single page, use its own examples:build script.
export default mergeConfig(base, {
  publicDir: false,
  plugins: [
    {
      name: 'shared-example-pages',
      configResolved(config: ResolvedConfig) {
        output = path.resolve(config.root, config.build.outDir)
      },
      async buildStart() {
        // Other vanilla examples already built into this directory must stay.
        for (const name of [...examples, assets])
          await rm(path.join(output, name), { recursive: true, force: true })
      },
      async closeBundle() {
        for (const name of examples) {
          const files = path.join(root, name, 'public')
          if (existsSync(files))
            await cp(files, path.join(output, name), { recursive: true })
        }
        // The ELK page links its notice beside itself.
        await cp(
          path.join(output, elkNotice),
          path.join(output, 'elk-layout', elkNotice),
          { recursive: true }
        )
      }
    }
  ],
  build: {
    emptyOutDir: false,
    assetsDir: assets,
    rollupOptions: {
      input: Object.fromEntries(
        examples.map((name) => [name, path.join(root, name, 'index.html')])
      )
    }
  }
})
