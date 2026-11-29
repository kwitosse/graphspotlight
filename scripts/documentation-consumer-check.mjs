import assert from 'node:assert/strict'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'
import { checkBatchMigration } from './migration-consumer-recipe.mjs'
import { checkIntegrationInspector } from './inspector-consumer-recipe.mjs'
import { checkGraphologyMigration } from './graphology-consumer-recipe.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = process.argv[2]
if (!output)
  throw new Error(
    'Usage: node scripts/documentation-consumer-check.mjs OUTPUT.json'
  )
try {
  const { execFileSync } = await import('node:child_process')
  if (
    execFileSync('git', ['status', '--porcelain'], {
      cwd: root,
      encoding: 'utf8'
    }).trim()
  )
    throw new Error(
      'Commit a cohesive clean source revision before collecting installed documentation evidence.'
    )
  await withPackedConsumer(
    root,
    async ({ consumer, run, artifacts, installation }) => {
      const source = path.join(root, 'docs/recipes/json-view.ts')
      await cp(source, path.join(consumer, 'json-view.ts'))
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
          'typed',
          'json-view.ts'
        ],
        consumer
      )
      await writeFile(
        path.join(consumer, 'probe.mjs'),
        `import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
for(const name of ['@graphspotlight/core','@graphspotlight/engine']) assert.ok(realpathSync(fileURLToPath(import.meta.resolve(name))).startsWith(process.cwd()+'/node_modules/'));
const {roundTripJsonView}=await import('./typed/json-view.js');
assert.throws(()=>roundTripJsonView('{"nodes":[{"id":1},{"id":"1"}]}'));
const result=roundTripJsonView('{"nodes":[{"id":"public"},{"id":"private"}]}');
assert.deepEqual(result.visibleIds,['public']);
assert.equal(result.restored.state.filters[0].codecId,'app.exclude-node.v1');
assert.equal(result.restored.state.version,1);
console.log(JSON.stringify({status:'passed',visibleIds:result.visibleIds,phases:result.restored.appliedPhases}));`
      )
      const result = JSON.parse(run(process.execPath, ['probe.mjs'], consumer))
      assert.equal(result.status, 'passed')
      const migration = await checkBatchMigration({ root, consumer, run })
      const integrationInspector = await checkIntegrationInspector({
        root,
        consumer,
        run
      })
      const graphologyMigration = await checkGraphologyMigration({
        root,
        consumer,
        run
      })
      await mkdir(path.dirname(path.resolve(output)), { recursive: true })
      await writeFile(
        output,
        JSON.stringify(
          {
            revision: run('git', ['rev-parse', 'HEAD']).trim(),
            sourceDirty:
              run('git', ['status', '--porcelain']).trim().length > 0,
            node: process.version,
            recipeSha256: createHash('sha256')
              .update(await readFile(source))
              .digest('hex'),
            artifacts,
            installation,
            result,
            migration,
            integrationInspector,
            graphologyMigration,
            scope:
              'Installed public exports, strict declarations and headless runtime; browser rendering is outside this recipe.'
          },
          null,
          2
        ) + '\n'
      )
    },
    {
      extraDependencies: [{ name: 'graphology' }, { name: 'graphology-types' }],
      consumerDependencies: [
        '@graphspotlight/adapter-graphology',
        '@graphspotlight/core',
        '@graphspotlight/engine',
        '@graphspotlight/layouts',
        '@graphspotlight/renderer',
        'graphology',
        'graphology-types',
        'typescript'
      ]
    }
  )
} catch (error) {
  throw new Error(
    'Documentation recipe failed. Inspect the original cause and the json-view/atomic-batch/inspector/graphology recipes against public exports, then rerun docs:consumer:check; do not relax types or bypass the installed consumer.',
    { cause: error }
  )
}
