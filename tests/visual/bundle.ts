import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import * as esbuild from 'esbuild'

const packages = fileURLToPath(new URL('../../packages', import.meta.url))

/** A page script, or a module for Node.js, with this repository's built packages. */
export async function bundle(
  page = 'page.ts',
  platform: 'browser' | 'node' = 'browser'
): Promise<string> {
  const { outputFiles } = await esbuild.build({
    entryPoints: [fileURLToPath(new URL(page, import.meta.url))],
    bundle: true,
    write: false,
    platform,
    format: platform === 'node' ? 'esm' : 'iife',
    external: ['@napi-rs/canvas'],
    target: 'es2022',
    // The source paths of this workspace must not replace the built packages.
    tsconfigRaw: {},
    plugins: [
      {
        name: 'workspace-packages',
        setup: ({ onResolve }) =>
          onResolve({ filter: /^@graphspotlight\// }, ({ path: specifier }) => {
            const [, folder, ...rest] = specifier.split('/')
            const subpath = rest.join('/')
            const directory = path.join(packages, folder)
            const { exports } = JSON.parse(
              readFileSync(path.join(directory, 'package.json'), 'utf8')
            ) as { exports: Record<string, { import: string }> }
            return {
              path: path.join(
                directory,
                exports[subpath ? `./${subpath}` : '.'].import
              )
            }
          })
      }
    ]
  })
  return outputFiles[0].text
}
