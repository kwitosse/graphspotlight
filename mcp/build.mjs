import { chmod, cp, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { bundleNotices } from '../scripts/bundle-notices.mjs'

const here = (file) => fileURLToPath(new URL(file, import.meta.url))
const packages = (file) => here(`../packages/${file}`)
const outDir = here('dist')
const viewDir = here('dist/view')

// Comments for other bundlers.
const onwarn = (warning, warn) => {
  if (warning.code !== 'INVALID_ANNOTATION') warn(warning)
}
const resolve = {
  alias: [
    {
      find: /^@graphspotlight\/layouts\/runtime$/,
      replacement: packages('layouts/dist/runtime.js')
    },
    {
      find: /^@graphspotlight\/([a-z-]+)\/internal$/,
      replacement: packages('$1/dist/internal.js')
    },
    {
      find: /^@graphspotlight\/([a-z-]+)$/,
      replacement: packages('$1/dist/index.js')
    }
  ]
}

await rm(outDir, { recursive: true, force: true })

// Assistants show one page without access to the network, so the scripts
// and the styles are part of it.
await build({
  configFile: false,
  root: here('view'),
  logLevel: 'warn',
  plugins: [bundleNotices()],
  resolve,
  build: {
    outDir: viewDir,
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: here('view/main.ts'),
      formats: ['iife'],
      name: 'graphspotlight',
      fileName: () => 'view.js'
    },
    rollupOptions: { output: { assetFileNames: 'view[extname]' }, onwarn }
  }
})
const [page, script, styles] = await Promise.all(
  ['view/index.html', 'dist/view/view.js', 'dist/view/view.css'].map((file) =>
    readFile(here(file), 'utf8')
  )
)
const viewHtml = page
  .replace('/* view.css */', () => styles)
  .replace('/* view.js */', () => script.replaceAll('</script', '<\\/script'))

await build({
  configFile: false,
  root: here('.'),
  logLevel: 'warn',
  plugins: [
    bundleNotices(),
    {
      name: 'view-html',
      resolveId: (id) => (id === 'virtual:view-html' ? `\0${id}` : undefined),
      load: (id) =>
        id === '\0virtual:view-html'
          ? `export default ${JSON.stringify(viewHtml)}`
          : undefined
    }
  ],
  resolve,
  ssr: { noExternal: true, target: 'node' },
  build: {
    outDir,
    emptyOutDir: false,
    ssr: true,
    minify: 'esbuild',
    target: 'node20',
    rollupOptions: {
      onwarn,
      input: { cli: here('src/cli.ts'), worker: here('src/worker.ts') },
      output: {
        banner: (chunk) => (chunk.name === 'cli' ? '#!/usr/bin/env node' : '')
      }
    }
  }
})
await chmod(here('dist/cli.js'), 0o755)
await cp(
  here('dist/view/THIRD_PARTY_NOTICES.txt'),
  here('dist/THIRD_PARTY_NOTICES.view.txt')
)
await rm(viewDir, { recursive: true })
await writeFile(here('dist/view.html'), viewHtml)
