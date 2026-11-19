import process from 'node:process'
import { Buffer } from 'node:buffer'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, externalSources, versionChecks }) => {
    await copyFile(
      path.join(root, 'scripts/export-browser-consumer.mjs'),
      path.join(consumer, 'export-check.mjs')
    )
    const result = JSON.parse(
      run(process.execPath, ['export-check.mjs'], consumer)
    )
    const report = {
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
      node: process.version,
      packageManager: run('pnpm', ['--version']).trim(),
      artifacts,
      externalSources,
      versionChecks,
      result
    }
    if (process.argv[2]) {
      const destination = path.resolve(process.argv[2])
      await mkdir(destination)
      const files = {}
      for (const source of [
        'graph.json',
        'api-graph.png',
        'api-graph.svg',
        'api-graph.pdf',
        'cli-result/graph.png',
        'cli-result/graph.svg',
        'cli-result/graph.pdf',
        'cli-result/manifest.json'
      ]) {
        const name = source.replaceAll('/', '-')
        await copyFile(
          path.join(consumer, source),
          path.join(destination, name)
        )
        const bytes = await readFile(path.join(destination, name))
        files[name] = {
          bytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex')
        }
      }
      const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`)
      await writeFile(path.join(destination, 'report.json'), bytes)
      files['report.json'] = {
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex')
      }
      await writeFile(
        path.join(destination, 'manifest.json'),
        `${JSON.stringify({ method: 'Actual installed offline tarball consumer, PNG/SVG reopen, independent PDF parser, CLI/API, abort and owned-browser cleanup; no performance measurement.', files }, null, 2)}\n`
      )
    }
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  },
  {
    extraDependencies: [
      { name: 'playwright', from: path.join(root, 'packages/export-browser') },
      { name: 'pdf-lib', from: root }
    ]
  }
)
