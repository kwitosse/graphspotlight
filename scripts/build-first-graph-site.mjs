import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('../examples/', import.meta.url))
const inputs = ['vanilla', 'react'].flatMap((framework) =>
  ['first-graph', 'quick-start'].map((lesson) =>
    path.join(root, framework, lesson, 'index.html')
  )
)

// The starters and the second lessons use the same SDK. Emit its real shared
// chunks once while keeping all four existing or documented HTML addresses.
await build({
  root,
  configFile: path.join(root, 'react/vite.config.ts'),
  base: './',
  publicDir: false,
  build: {
    outDir: '../dist/first-graph-site',
    assetsDir: 'first-graph-assets',
    emptyOutDir: true,
    rollupOptions: { input: inputs }
  }
})
