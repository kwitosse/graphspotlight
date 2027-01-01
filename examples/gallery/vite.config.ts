import { productAppearance } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { landingRecipe } from '../../scripts/landing-recipe.mjs'
import { existsSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { build, type BuildOptions } from 'esbuild'
import { defineConfig } from 'vite'
import siteLinks from '../shared/site-links.json'
import manifest from '../manifest.json'
import { populateGalleryCatalog } from './catalog-html'

function packageEntry(packagePath: string): string {
  return fileURLToPath(
    new URL(`../../packages/${packagePath}/dist/index.js`, import.meta.url)
  )
}

const catalogController = new URL('./src/catalog.ts', import.meta.url)
const catalogControllerSlot = '<!-- gallery-catalog-controller -->'
let catalogTarget: BuildOptions['target']

export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    bundleNotices(),
    productAppearance('gallery'),
    landingRecipe(),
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
            html.replace(
              '<!-- site-links -->',
              siteLinks
                .map(({ label, path }) => {
                  const href =
                    path === 'gallery/#examples'
                      ? '#examples'
                      : path.startsWith('https:')
                        ? path
                        : '../' + path
                  return `<a href="${href}">${label}</a>`
                })
                .join('')
            ),
            manifest.examples,
            (id) => {
              const exists = (file: string) =>
                existsSync(new URL(`./previews/${file}.webp`, import.meta.url))
              if (!exists(id)) return false
              return exists(`dark/${id}`) ? 'both' : 'light'
            }
          )
          const { outputFiles } = await build({
            entryPoints: [fileURLToPath(catalogController)],
            bundle: true,
            write: false,
            format: 'iife',
            minify: true,
            target: catalogTarget
          })
          const code = outputFiles[0].text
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
    },
    {
      // PERF-09 #130: the hero graph chunk is a dynamic import that otherwise
      // starts downloading only after the HTML, CSS and entry script finished.
      // scripts/site-home.mjs keeps this preload on Home only.
      name: 'graphora-gallery-hero-preload',
      transformIndexHtml: {
        order: 'post',
        handler(html, context) {
          if (context.bundle === undefined) return html
          const hero = Object.values(context.bundle).find(
            (item) =>
              item.type === 'chunk' &&
              item.moduleIds.some((id) => id.endsWith('/gallery/src/hero.ts'))
          )
          if (hero === undefined)
            throw new Error('Gallery hero chunk is missing for preloading')
          const href = JSON.stringify(`./${hero.fileName}`)
          const entry = '<script type="module" crossorigin'
          if (!html.includes(entry))
            throw new Error('Gallery entry script is missing for preloading')
          // Run before the stylesheet link: an inline script after a pending
          // stylesheet would wait for it before starting the preload.
          const preload =
            '<script id="hero-preload">{' +
            " const link = document.createElement('link');" +
            " link.rel = 'modulepreload'; link.crossOrigin = '';" +
            ` link.href = ${href}; document.head.append(link) }</script>\n    `
          return html.replace(entry, () => preload + entry)
        }
      }
    }
  ],
  worker: { plugins: () => [bundleNotices({ worker: true })] },
  resolve: {
    alias: {
      '@graphspotlight/engine/internal': packageEntry('engine').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/interactions/internal': packageEntry(
        'interactions'
      ).replace(/index\.js$/, 'internal.js'),
      '@graphspotlight/renderer/internal': packageEntry('renderer').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/renderer/pdf': packageEntry('renderer').replace(
        /index\.js$/,
        'pdf.js'
      ),
      '@graphspotlight/core': packageEntry('core'),
      '@graphspotlight/engine': packageEntry('engine'),
      '@graphspotlight/interactions': packageEntry('interactions'),
      '@graphspotlight/layouts/browser': packageEntry('layouts').replace(
        /index\.js$/,
        'browser.js'
      ),
      '@graphspotlight/analytics/internal': packageEntry('analytics').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/core/internal': packageEntry('core').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/layouts/internal': packageEntry('layouts').replace(
        /index\.js$/,
        'internal.js'
      ),
      '@graphspotlight/layouts/runtime': packageEntry('layouts').replace(
        /index\.js$/,
        'runtime.js'
      ),
      '@graphspotlight/layouts': packageEntry('layouts'),
      '@graphspotlight/renderer': packageEntry('renderer')
    }
  }
})
