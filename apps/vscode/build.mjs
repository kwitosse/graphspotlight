/* Builds the extension into dist/. With --package it also writes a .vsix. */
import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { noticesForModules } from '../../scripts/bundle-notices.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const at = (name) => path.join(here, name)
const VSCE = '@vscode/vsce@4.1.1'

await rm(at('dist'), { recursive: true, force: true })
const shared = {
  absWorkingDir: here,
  bundle: true,
  minify: true,
  metafile: true,
  legalComments: 'none',
  logLevel: 'warning',
  // Packages come from their sources, through the paths in this file.
  tsconfig: at('tsconfig.json')
}
const results = await Promise.all([
  build({
    ...shared,
    entryPoints: ['src/extension.ts', 'src/worker.ts'],
    outdir: 'dist',
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['vscode']
  }),
  build({
    ...shared,
    entryPoints: { view: 'src/view/main.tsx' },
    outdir: 'dist/view',
    platform: 'browser',
    format: 'iife',
    target: 'chrome134',
    define: { 'process.env.NODE_ENV': '"production"' }
  })
])
const modules = results.flatMap(({ metafile }) =>
  Object.values(metafile.outputs).flatMap(({ inputs }) =>
    Object.entries(inputs)
      .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
      .map(([name]) => path.join(here, name))
  )
)

if (process.argv.includes('--package')) {
  // Only what the extension needs goes into the package.
  const folder = at('dist/package')
  const manifest = JSON.parse(await readFile(at('package.json'), 'utf8'))
  delete manifest.scripts
  delete manifest.devDependencies
  await mkdir(folder)
  const file = `${manifest.name}-${manifest.version}.vsix`
  await Promise.all([
    ...['extension.js', 'worker.js', 'view'].map((name) =>
      cp(at(`dist/${name}`), path.join(folder, 'dist', name), {
        recursive: true
      })
    ),
    cp(at('media'), path.join(folder, 'media'), { recursive: true }),
    cp(at('README.md'), path.join(folder, 'README.md')),
    cp(at('CHANGELOG.md'), path.join(folder, 'CHANGELOG.md')),
    cp(at('../../LICENSE'), path.join(folder, 'LICENSE')),
    writeFile(
      path.join(folder, 'package.json'),
      JSON.stringify(manifest, null, 2)
    ),
    writeFile(
      path.join(folder, 'THIRD-PARTY-NOTICES.txt'),
      (await noticesForModules(modules))
        .map(
          ({ name, version, texts }) =>
            `${name} ${version}\n\n${texts.map(({ bytes }) => String(bytes)).join('\n')}`
        )
        .join(`\n${'-'.repeat(72)}\n\n`)
    )
  ])
  const { status } = spawnSync(
    'npx',
    [
      '--yes',
      VSCE,
      'package',
      '--no-dependencies',
      '--out',
      at(`dist/${file}`)
    ],
    { cwd: folder, stdio: 'inherit', shell: process.platform === 'win32' }
  )
  process.exitCode = status ?? 1
}
