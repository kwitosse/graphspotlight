import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(process.argv[2] ?? '/tmp/lay05-packed-consumer')
await mkdir(output, { recursive: true })
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    artifacts,
    installation,
    externalPacking,
    versionChecks
  }) => {
    const source = await readFile(
      path.join(root, 'scripts/local-group-packed-consumer.ts')
    )
    await writeFile(path.join(consumer, 'local-groups.ts'), source)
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
        '--outDir',
        'build',
        'local-groups.ts'
      ],
      consumer
    )
    const result = JSON.parse(
      run(process.execPath, ['build/local-groups.js'], consumer)
    )
    const probe =
      "import {realpathSync} from 'node:fs'; import {fileURLToPath} from 'node:url';const names=['@graphspotlight/engine','@graphspotlight/core','@graphspotlight/layouts','@graphspotlight/renderer'];const paths=names.map(name=>({name,path:realpathSync(fileURLToPath(import.meta.resolve(name)))}));console.log(JSON.stringify(paths))"
    const resolutions = JSON.parse(
      run(process.execPath, ['--input-type=module', '-e', probe], consumer)
    )
    for (const entry of resolutions) {
      assert.ok(entry.path.startsWith(consumer + '/node_modules/'), entry.path)
      assert.ok(!entry.path.includes('/packages/'), entry.path)
    }
    const report = {
      sourceRevision: run('git', ['rev-parse', 'HEAD']).trim(),
      sourceDirty: run('git', ['status', '--porcelain']).trim() !== '',
      fixtureSha256: createHash('sha256').update(source).digest('hex'),
      consumer:
        'fresh isolated offline tarballs, strict installed declarations, no source aliases',
      installation,
      externalPacking,
      artifacts,
      versionChecks,
      resolutions,
      result
    }
    await writeFile(
      path.join(output, 'report.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    await copyFile(
      path.join(consumer, 'package.json'),
      path.join(output, 'consumer-package.json')
    )
    await copyFile(
      path.join(consumer, 'pnpm-lock.yaml'),
      path.join(output, 'consumer-pnpm-lock.yaml')
    )
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  }
)
