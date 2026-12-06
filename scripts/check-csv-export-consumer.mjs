import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { constants } from 'node:fs'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== '--export' || !args[1]))
  throw new Error(
    'Usage: node scripts/check-csv-export-consumer.mjs [--export new-archive.tgz]'
  )
const recipePath = 'apps/storybook/src/recipes/csv-export.ts'
const templatePath = 'examples/vanilla/local-csv-recipe'
const work = await mkdtemp(path.join(tmpdir(), 'graphspotlight-csv-'))
const run = (command, args, cwd = root) =>
  execFileSync(command, args, {
    cwd,
    env: {
      ...process.env,
      NODE_PATH: '',
      NODE_OPTIONS: '',
      npm_config_update_notifier: 'false'
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  }).trim()

async function exportProject(packs, archive) {
  const project = path.join(work, 'local-csv-recipe')
  await mkdir(project)
  await rename(packs, path.join(project, 'packs'))
  for (const name of ['README.md', 'package.json', 'export.mjs']) {
    await copyFile(
      path.join(root, templatePath, name),
      path.join(project, name)
    )
  }
  await copyFile(
    path.join(root, recipePath),
    path.join(project, 'csv-export.ts')
  )
  await copyFile(path.join(root, 'LICENSE'), path.join(project, 'LICENSE'))
  const revision = run('git', ['rev-parse', 'HEAD'])
  const changes = run('git', [
    'status',
    '--short',
    '--',
    'packages/core',
    'packages/adapter-csv',
    recipePath,
    templatePath,
    'scripts/check-csv-export-consumer.mjs',
    'tsconfig.base.json',
    'pnpm-lock.yaml'
  ])
  await writeFile(
    path.join(project, 'revision.txt'),
    revision +
      '\n' +
      (changes ? 'Local edits to project inputs were present.\n' : '')
  )
  const offline = ['--offline', '--ignore-scripts', '--no-audit', '--no-fund']
  run(
    'npm',
    [
      'install',
      '--package-lock-only',
      ...offline,
      '--cache',
      path.join(work, 'npm-cache')
    ],
    project
  )
  const packedProject = path.join(work, 'project.tgz')
  run('tar', ['-czf', packedProject, 'local-csv-recipe'], work)

  const unpack = path.join(work, 'unpack')
  await mkdir(unpack)
  run('tar', ['-xzf', packedProject, '-C', unpack])
  const installed = path.join(unpack, 'local-csv-recipe')
  run(
    'npm',
    ['ci', ...offline, '--cache', path.join(unpack, 'empty-cache')],
    installed
  )
  for (const [scope, expectedNodes, expectedEdges] of [
    ['visible', 2, 2],
    ['source', 3, 3]
  ]) {
    run(process.execPath, ['export.mjs', scope, scope], installed)
    const table = async (name) =>
      (await readFile(path.join(installed, scope, name + '.csv'), 'utf8'))
        .trimEnd()
        .split('\r\n')
        .slice(1)
    const nodes = await table('nodes')
    const edges = await table('edges')
    assert.equal(nodes.length, expectedNodes)
    assert.equal(edges.length, expectedEdges)
    assert.equal(
      nodes.some((row) => row.includes('Archive')),
      scope === 'source'
    )
    assert.deepEqual(
      edges.filter((row) => row.includes('__edge:42->001:')),
      ['__edge:42->001:1,42,001,true,', '__edge:42->001:2,42,001,false,']
    )
  }
  await copyFile(packedProject, archive, constants.COPYFILE_EXCL)
  process.stdout.write('Offline project checked and saved to ' + archive + '\n')
}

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
    path.join(root, recipePath),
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
  if (args.length) await exportProject(packs, path.resolve(args[1]))
} finally {
  await rm(work, { recursive: true, force: true })
}
