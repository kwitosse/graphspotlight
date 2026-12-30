// Bundles the browser pages: this repository's built packages and the other
// libraries from node_modules.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import * as esbuild from 'esbuild'

const here = fileURLToPath(new URL('.', import.meta.url))
const packages = path.resolve(here, '../../packages')

const reactAt = (name) => path.resolve(here, '../../node_modules', name)

/** Finds the built packages of a checkout. */
export const workspacePackages = (packages) => ({
  name: 'workspace-packages',
  setup(build) {
    build.onResolve({ filter: /^@graphspotlight\// }, ({ path: specifier }) => {
      const [, folder, subpath] = specifier.match(
        /^@graphspotlight\/([^/]+)(?:\/(.+))?$/
      )
      const directory = path.join(packages, folder)
      const { exports } = JSON.parse(
        readFileSync(path.join(directory, 'package.json'), 'utf8')
      )
      const entry = exports[subpath ? `./${subpath}` : '.']
      return { path: path.join(directory, entry.import ?? entry.default) }
    })
  }
})

export async function buildPages(outdir) {
  // One by one, or a page would also load what only the others need.
  for (const page of ['page', 'input-page', 'navigation', 'updates', 'cards'])
    await buildPage(page, outdir)
}

const buildPage = (page, outdir) =>
  esbuild.build({
    entryPoints: [path.join(here, `browser/${page}.mjs`)],
    outdir,
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    target: 'es2022',
    loader: { '.css': 'text' },
    define: {
      'process.env.NODE_ENV': '"production"',
      __VUE_OPTIONS_API__: 'false',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false'
    },
    // React Flow brings its own copy, and two of them do not work together.
    alias: { react: reactAt('react'), 'react-dom': reactAt('react-dom') },
    plugins: [workspacePackages(packages)],
    logLevel: 'error'
  })
