import { fileURLToPath, URL } from 'node:url'
import { defineConfig, transformWithEsbuild, type Plugin } from 'vite'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'

const dist = (file: string) =>
  fileURLToPath(new URL(`../../packages/${file}`, import.meta.url))

/**
 * Vite keeps the whitespace of ES libraries, because another bundler usually
 * follows. Here the notebook loads the file as it is.
 */
const compact: Plugin = {
  name: 'graphspotlight-compact',
  enforce: 'post',
  async generateBundle(_options, bundle) {
    for (const [file, output] of Object.entries(bundle)) {
      // The view never starts a worker, because a notebook loads one file.
      if (/^assets\/[a-z]+-worker-/.test(file)) delete bundle[file]
      else if (output.type === 'chunk') {
        const { code } = await transformWithEsbuild(output.code, file, {
          minify: true,
          legalComments: 'none',
          target: 'es2022',
          sourcemap: false
        })
        output.code = code
      }
    }
  }
}

// Notebooks load one file, so the layouts are part of it.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [bundleNotices(), compact],
  resolve: {
    alias: [
      {
        find: /^@graphspotlight\/layouts\/runtime$/,
        replacement: dist('layouts/dist/runtime.js')
      },
      {
        find: /^@graphspotlight\/([a-z-]+)\/internal$/,
        replacement: dist('$1/dist/internal.js')
      },
      {
        find: /^@graphspotlight\/([a-z-]+)$/,
        replacement: dist('$1/dist/index.js')
      }
    ]
  },
  build: {
    outDir: '../src/graphspotlight/static',
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: 'src/widget.ts',
      formats: ['es'],
      fileName: () => 'widget.js'
    },
    rollupOptions: { output: { inlineDynamicImports: true } }
  }
})
