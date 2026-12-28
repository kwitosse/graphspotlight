import { mkdir, rename, rm } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'

import { svelte } from '@sveltejs/vite-plugin-svelte'
import { mergeConfig, type ResolvedConfig } from 'vite'
import base from '../react/vite.config'

const examples = [
  'react/basic',
  'react/callbacks',
  'vue/basic',
  'vue/building-blocks',
  'vue/node-cards',
  'svelte/basic',
  'svelte/building-blocks',
  'svelte/node-cards',
  'angular/basic',
  'angular/building-blocks',
  'angular/node-cards'
]
const root = fileURLToPath(new URL('../', import.meta.url))
const assetsDir = '_binding-assets'
// Notices are emitted at the build root; keep them with the shared assets so
// they never collide with root-level notices of other site builds.
const notices = [
  'THIRD_PARTY_NOTICES.txt',
  'third-party-modules.json',
  'GRAPHORA-LICENSE.txt',
  'third-party'
]
let output: string

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

// The basic React and Vue binding examples share the engine, renderer,
// layouts and interactions. Building them together keeps one copy of those
// modules so the complete site stays within the receiver's 100 MiB limit.
export default mergeConfig(base, {
  root,
  publicDir: false,
  resolve: {
    alias: {
      '@graphspotlight/vue': packageEntry('vue'),
      '@graphspotlight/svelte': packageEntry('svelte'),
      '@graphspotlight/angular': packageEntry('angular')
    }
  },
  plugins: [
    svelte(),
    {
      name: 'framework-binding-example-output',
      configResolved(config: ResolvedConfig) {
        output = path.resolve(config.root, config.build.outDir)
      },
      async buildStart() {
        // Other examples already built into this directory must stay.
        for (const name of [...examples, assetsDir])
          await rm(path.join(output, name), { recursive: true, force: true })
      },
      async closeBundle() {
        await mkdir(path.join(output, assetsDir), { recursive: true })
        for (const name of notices)
          await rename(
            path.join(output, name),
            path.join(output, assetsDir, name)
          ).catch((error: NodeJS.ErrnoException) => {
            // `third-party/` holds Worker notices and exists only when a
            // Worker is emitted; the React/Vue basics emit none (#389).
            if (!(error.code === 'ENOENT' && name === 'third-party'))
              throw error
          })
      }
    }
  ],
  build: {
    emptyOutDir: false,
    assetsDir,
    rollupOptions: {
      input: Object.fromEntries(
        examples.map((name) => [name, path.join(root, name, 'index.html')])
      )
    }
  }
})
