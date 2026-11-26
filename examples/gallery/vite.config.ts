import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'

import { transform, type TransformOptions } from 'esbuild'
import { defineConfig } from 'vite'
import manifest from '../manifest.json'
import { populateGalleryCatalog } from './catalog-html'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

const catalogController = new URL('./src/catalog.ts', import.meta.url)
const catalogControllerSlot = '<!-- gallery-catalog-controller -->'
let catalogTarget: TransformOptions['target']

export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    bundleNotices(),
    productAppearance('gallery'),
    {
      name: 'graphora-gallery-catalog',
      configResolved({ build }) {
        catalogTarget = build.target || undefined
      },
      buildStart() {
        this.addWatchFile(fileURLToPath(catalogController))
      },
      transformIndexHtml: {
        order: 'pre',
        async handler(html) {
          const catalog = populateGalleryCatalog(
            html,
            manifest.examples,
            (id) =>
              existsSync(new URL(`./previews/${id}.webp`, import.meta.url))
          )
          const { code } = await transform(
            await readFile(catalogController, 'utf8'),
            {
              loader: 'ts',
              format: 'iife',
              minify: true,
              target: catalogTarget
            }
          )
          if (!catalog.includes(catalogControllerSlot))
            throw new Error('Gallery markup is missing its controller slot')
          // A closing tag in an embedded string must stay inside the script.
          const inline = code.replace(
            /<\/script/gi,
            (tag) => `<\\/${tag.slice(2)}`
          )
          return catalog.replace(
            catalogControllerSlot,
            () => `<script id="gallery-catalog-controller">${inline}</script>`
          )
        }
      }
    }
  ],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: {
      '@graphora/core': packageEntry('core'),
      '@graphora/engine': packageEntry('engine'),
      '@graphora/interactions': packageEntry('interactions'),
      '@graphora/layouts': packageEntry('layouts'),
      '@graphora/renderer': packageEntry('renderer')
    }
  }
})
