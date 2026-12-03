import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const work = await mkdtemp(path.join(tmpdir(), 'graphspotlight-csv-'))
const run = (command, args, cwd = root) =>
  execFileSync(command, args, {
    cwd,
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  }).trim()

try {
  run('pnpm', ['exec', 'tsc', '-b', 'packages/adapter-csv'])
  const packs = path.join(work, 'packs')
  const consumer = path.join(work, 'consumer')
  await mkdir(packs)
  await mkdir(consumer)
  const dependencies = {}
  for (const name of ['core', 'adapter-csv']) {
    const archive = path.join(packs, `${name}.tgz`)
    run('pnpm', ['pack', '--out', archive], path.join(root, 'packages', name))
    dependencies[`@graphspotlight/${name}`] = `file:${archive}`
  }
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module', dependencies })
  )
  await writeFile(
    path.join(consumer, 'pnpm-workspace.yaml'),
    JSON.stringify({ packages: ['.'], overrides: dependencies })
  )
  run(
    'pnpm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--store-dir',
      path.join(work, 'store')
    ],
    consumer
  )
  await copyFile(
    path.join(root, 'apps/storybook/src/recipes/csv-export.ts'),
    path.join(consumer, 'csv-export.ts')
  )
  run(
    process.execPath,
    [
      path.join(root, 'node_modules/typescript/bin/tsc'),
      '--strict',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--outDir',
      'dist',
      'csv-export.ts'
    ],
    consumer
  )

  const proof = run(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import assert from 'node:assert/strict'
    import { realpathSync } from 'node:fs'
    import { fileURLToPath } from 'node:url'
    import { exportCsvSelection } from './dist/csv-export.js'
    for (const name of ['@graphspotlight/core', '@graphspotlight/adapter-csv']) {
      const installed = realpathSync(fileURLToPath(import.meta.resolve(name)))
      assert.ok(installed.startsWith(process.cwd() + '/node_modules/'), installed)
    }
    const source = exportCsvSelection('source', true)
    const unfiltered = exportCsvSelection('visible', false)
    const visible = exportCsvSelection('visible', true, { delimiter: ';' })
    const spreadsheet = exportCsvSelection('visible', true, { spreadsheetSafe: true })
    assert.ok(source.ok && unfiltered.ok && visible.ok && spreadsheet.ok)
    const parallel = [
      ['__edge:42->001:1', '42', '001', true],
      ['__edge:42->001:2', '42', '001', false]
    ]
    const topology = ({graph}) => graph.edges.map(({id, source, target, directed}) => [id, source, target, directed])
    assert.deepEqual(source.graph.nodes.map(({id}) => id), ['42', '001', '003'])
    assert.deepEqual(topology(source), [['backup', '003', '42', false], ...parallel])
    assert.equal(unfiltered.edges.text, source.edges.text)
    assert.deepEqual(visible.graph.nodes.map(({id}) => id), ['42', '001'])
    assert.deepEqual(topology(visible), parallel)
    assert.equal(visible.nodes.text, 'id;label\\r\\n42;Gateway\\r\\n001;=Orders\\r\\n')
    assert.equal(spreadsheet.graph.nodes[1].label, "'=Orders")
    console.log('CSV packed consumer passed: installed declarations, mixed IDs, stable parallel edges and opt-in spreadsheet mode')
  `
    ],
    consumer
  )
  process.stdout.write(`${proof}\n`)
} finally {
  await rm(work, { recursive: true, force: true })
}
