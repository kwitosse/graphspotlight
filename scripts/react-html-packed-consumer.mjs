import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? '/tmp/graphora-react-html-consumer'
)
await mkdir(output, { recursive: true })
await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, versionChecks }) => {
    const fixture = path.join(consumer, 'fixture')
    await mkdir(fixture)
    for (const name of ['index.html', 'main.tsx'])
      await copyFile(
        path.join(root, 'examples/performance/react-html', name),
        path.join(fixture, name)
      )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--skipLibCheck',
        '--noEmit',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--jsx',
        'react-jsx',
        'fixture/main.tsx'
      ],
      consumer
    )
    const verifyImports = `
    import { realpathSync, writeFileSync } from 'node:fs';
    import { fileURLToPath } from 'node:url';
    const imports = ['@graphspotlight/engine', '@graphspotlight/renderer',
      '@graphspotlight/interactions', '@graphspotlight/react', 'react', 'react-dom/client'];
    writeFileSync('resolutions.json', JSON.stringify(imports.map(name =>
      realpathSync(fileURLToPath(import.meta.resolve(name))))));
  `
    await writeFile(path.join(consumer, 'verify-imports.mjs'), verifyImports)
    run(process.execPath, ['verify-imports.mjs'], consumer)
    const resolutions = JSON.parse(
      await readFile(path.join(consumer, 'resolutions.json'), 'utf8')
    )
    for (const resolution of resolutions)
      assert(
        resolution.startsWith(path.join(consumer, 'node_modules') + path.sep),
        resolution
      )
    await build({
      root: fixture,
      configFile: false,
      build: { outDir: path.join(output, 'site'), emptyOutDir: true }
    })
    await writeFile(
      path.join(output, 'installed.json'),
      JSON.stringify(
        {
          artifacts,
          versionChecks,
          resolutions
        },
        null,
        2
      ) + '\n'
    )
  }
)
