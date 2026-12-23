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
const libraries = ['react-flow', 'cytoscape', 'vis-network']

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['react', 'react-dom'],
    // Use the packages of this checkout. Run `pnpm build` in the root first.
    alias: Object.fromEntries(
      packages.map((name) => [
        `@graphspotlight/${name}`,
        local(`../../packages/${name}/dist/index.js`)
      ])
    )
  },
  build: {
    outDir: '../../dist/examples/migrations',
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        libraries.flatMap((library) =>
          ['before', 'after'].map((page) => [
            `${library}-${page}`,
            local(`./${library}/${page}.html`)
          ])
        )
      )
    }
  },
  server: { fs: { allow: ['../..'] } }
})
