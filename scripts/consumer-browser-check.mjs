import process from 'node:process'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { withPackedConsumer } from './packed-consumer.mjs'

if (!process.argv[2] || process.argv.length > 4)
  throw new Error(
    'Usage: node scripts/consumer-browser-check.mjs OUTPUT [npm|pnpm|both]'
  )
const selected = process.argv[3] ?? 'both'
if (!['npm', 'pnpm', 'both'].includes(selected))
  throw new Error('Unknown installer')
if (
  !['linux', 'darwin'].includes(process.platform) ||
  !['x64', 'arm64'].includes(process.arch)
)
  throw new Error(
    'This fixture supports installed Linux and macOS x64/ARM64 native bundlers only.'
  )
const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(path.join(root, 'package.json'))
const esbuildSource = path.dirname(require.resolve('esbuild/package.json'))
const viteSource = path.dirname(require.resolve('vite/package.json'))
const rollupSource = path.dirname(
  createRequire(path.join(viteSource, 'package.json')).resolve(
    'rollup/package.json'
  )
)
const libc = process.report.getReport().header.glibcVersionRuntime
  ? 'gnu'
  : 'musl'
const esbuildBinary = `@esbuild/${process.platform}-${process.arch}`
const rollupBinary =
  process.platform === 'linux'
    ? `@rollup/rollup-linux-${process.arch}-${libc}`
    : `@rollup/rollup-darwin-${process.arch}`
const output = path.resolve(process.argv[2])
await mkdir(output)
for (const packageManager of selected === 'both'
  ? ['npm', 'pnpm']
  : [selected]) {
  const destination = path.join(output, packageManager)
  await mkdir(destination)
  await withPackedConsumer(
    root,
    async ({
      consumer,
      run,
      installation,
      artifacts,
      versionChecks,
      externalSources,
      externalPacking
    }) => {
      await cp(path.join(root, 'scripts/consumer-fixtures'), consumer, {
        recursive: true
      })
      await cp(
        path.join(root, 'scripts/consumer-browser-driver.mjs'),
        path.join(consumer, 'browser-driver.mjs')
      )
      for (const filename of packageManager === 'npm'
        ? ['package.json', 'package-lock.json']
        : ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'])
        await cp(
          path.join(consumer, filename),
          path.join(destination, `consumer-${filename}`)
        )
      await writeFile(
        path.join(destination, 'preparation.json'),
        JSON.stringify(
          {
            revision: run('git', ['rev-parse', 'HEAD']).trim(),
            sourceDirty:
              run('git', ['status', '--porcelain']).trim().length > 0,
            node: process.version,
            installation,
            externalPacking,
            artifacts,
            versionChecks,
            externalSources,
            status: 'installed; typing, SSR and browser matrix not yet accepted'
          },
          null,
          2
        ) + '\n'
      )
      run(
        process.execPath,
        [
          'node_modules/typescript/bin/tsc',
          '--strict',
          '--module',
          'NodeNext',
          '--moduleResolution',
          'NodeNext',
          '--target',
          'ES2022',
          '--jsx',
          'react',
          '--outDir',
          'typed',
          'GraphClient.tsx',
          'graph.ts',
          'probe.ts',
          'vanilla.ts',
          'react.tsx'
        ],
        consumer
      )
      const ssr = JSON.parse(run(process.execPath, ['ssr-probe.mjs'], consumer))
      await writeFile(
        path.join(destination, 'recipe-ssr.json'),
        JSON.stringify(ssr, null, 2) + '\n'
      )
      run(process.execPath, ['browser-driver.mjs', destination], consumer)
      const matrix = JSON.parse(
        await readFile(path.join(destination, 'matrix.json'), 'utf8')
      )
      const report = {
        revision: run('git', ['rev-parse', 'HEAD']).trim(),
        sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
        node: process.version,
        platform: `${process.platform}-${process.arch}-${libc}`,
        installation,
        externalPacking,
        artifacts,
        externalSources,
        versionChecks,
        ssr,
        matrix,
        scope:
          'Installed tarballs, guarded SSR recipe, strict installed declarations and actual root/subpath Vanilla/React module Workers, CSS, SVG and disposal. No Next.js framework build, publication or performance acceptance.'
      }
      await writeFile(
        path.join(destination, 'report.json'),
        JSON.stringify(report, null, 2) + '\n'
      )
      process.stdout.write(
        JSON.stringify({
          packageManager,
          cases: matrix.cases.length,
          artifacts: artifacts.length,
          sourceDirty: report.sourceDirty
        }) + '\n'
      )
    },
    {
      packageManager,
      npmPackedDependencies: [esbuildBinary],
      consumerDependencies: [
        '@graphspotlight/core',
        '@graphspotlight/engine',
        '@graphspotlight/renderer',
        '@graphspotlight/layouts',
        '@graphspotlight/react',
        'react',
        'react-dom',
        '@types/react',
        '@types/react-dom',
        'typescript',
        'vite',
        'playwright',
        esbuildBinary,
        rollupBinary
      ],
      extraDependencies: [
        { name: 'vite', from: root },
        { name: esbuildBinary, from: esbuildSource },
        { name: rollupBinary, from: rollupSource },
        { name: 'playwright', from: path.join(root, 'packages/export-browser') }
      ]
    }
  )
}
const files = {}
async function enumerate(directory) {
  const { readdir } = await import('node:fs/promises')
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, item.name)
    if (item.isDirectory()) await enumerate(filename)
    else {
      const bytes = await readFile(filename)
      files[path.relative(output, filename)] = {
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex')
      }
    }
  }
}
await enumerate(output)
await writeFile(
  path.join(output, 'manifest.json'),
  JSON.stringify(
    {
      scope:
        'External consumer matrix; actual installer/build/browser versions and source-specific reports',
      files
    },
    null,
    2
  ) + '\n'
)
