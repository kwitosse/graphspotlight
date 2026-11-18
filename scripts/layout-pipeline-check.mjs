import assert from 'node:assert/strict'
import {
  copyFile,
  mkdir,
  readFile,
  writeFile,
  realpath
} from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'
import { log } from 'node:console'
import path from 'node:path'
import process from 'node:process'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    packages,
    artifacts,
    versionChecks,
    installation
  }) => {
    const source = await readFile(
      path.join(root, 'scripts/layout-pipeline-consumer.ts'),
      'utf8'
    )
    await copyFile(
      path.join(root, 'scripts/layout-pipeline-consumer.ts'),
      path.join(consumer, 'pipeline.ts')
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
        '--outDir',
        'build',
        'pipeline.ts'
      ],
      consumer
    )
    const result = JSON.parse(
      run(process.execPath, ['build/pipeline.js'], consumer)
    )
    const probe =
      "import {log} from 'node:console'; import {realpathSync} from 'node:fs'; import {fileURLToPath} from 'node:url'; const names=JSON.parse(process.argv[1]); for(const name of names){const p=realpathSync(fileURLToPath(import.meta.resolve(name)));if(!p.startsWith(process.cwd()+'/node_modules/')||p.includes('/packages/'))throw new Error(p);await import(name)} log(JSON.stringify(names))"
    const imports = JSON.parse(
      run(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          probe,
          JSON.stringify(packages.map((p) => p.name))
        ],
        consumer
      )
    )
    assert.equal(imports.length, packages.length)
    assert.equal((await realpath(consumer)).startsWith(root), false)
    const report = {
      revision: execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: root,
        encoding: 'utf8'
      }).trim(),
      consumer: 'isolated offline installed tarballs; no source aliases',
      sourceSha256: createHash('sha256').update(source).digest('hex'),
      installation,
      versionChecks,
      artifacts,
      imports,
      result
    }
    await mkdir(path.join(root, 'docs/evidence'), { recursive: true })
    await writeFile(
      path.join(root, 'docs/evidence/layout-pipeline-consumer-2026-11-18.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    log(
      JSON.stringify({
        revision: report.revision,
        imports: imports.length,
        result
      })
    )
  }
)
