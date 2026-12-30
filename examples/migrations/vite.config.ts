import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const packages = [
  'core',
  'engine',
  'renderer',
  'layouts',
  'interactions',
  'react'
]
const pages = [
  ...[
    'react-flow',
    'cytoscape',
    'sigma',
    'vis-network',
    'react-force-graph'
  ].flatMap((library) => [`${library}/before`, `${library}/after`]),
  // yFiles and GoJS need a license, so this repository does not install them.
  'yfiles/after',
  'gojs/after'
]

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['react', 'react-dom'],
    // Use the packages of this checkout. Run `pnpm build` in the root first.
    alias: [
      {
        find: /^@graphspotlight\/(\w+)\/internal$/,
        replacement: local('../../packages/') + '$1/dist/internal.js'
      },
      {
        find: /^@graphspotlight\/(layouts|renderer)\/(\w+)$/,
        replacement: local('../../packages/') + '$1/dist/$2.js'
      },
      ...packages.map((name) => ({
        find: `@graphspotlight/${name}`,
        replacement: local(`../../packages/${name}/dist/index.js`)
      }))
    ]
  },
  build: {
    outDir: '../../dist/examples/migrations',
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        pages.map((page) => [page.replace('/', '-'), local(`./${page}.html`)])
      )
    }
  },
  server: { fs: { allow: ['../..'] } }
})
