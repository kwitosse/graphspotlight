import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  readdir,
  readFile,
  writeFile,
  mkdir,
  rm,
  copyFile,
  realpath
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import {
  inspectGraphoraArtifact,
  validateArtifactVersions
} from './artifact-inspection.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const work = await mkdtemp(path.join(tmpdir(), 'graphora-artifact-'))
const run = (command, args, cwd = root) =>
  execFileSync(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
  })
try {
  run('pnpm', ['clean'])
  run('pnpm', ['build'])
  const packs = path.join(work, 'packs')
  const consumer = path.join(work, 'consumer')
  await mkdir(packs)
  await mkdir(consumer)
  const packages = []
  for (const folder of (await readdir(path.join(root, 'packages'))).sort()) {
    const source = path.join(root, 'packages', folder)
    const manifest = JSON.parse(
      await readFile(path.join(source, 'package.json'), 'utf8')
    )
    run('pnpm', ['pack', '--pack-destination', packs], source)
    packages.push(manifest)
  }
  const artifacts = []
  const dependencies = {}
  for (const name of [
    'react',
    'react-dom',
    '@types/react',
    '@types/react-dom',
    'typescript'
  ]) {
    dependencies[name] = JSON.parse(
      await readFile(
        path.join(root, 'node_modules', name, 'package.json'),
        'utf8'
      )
    ).version
  }
  const externalSources = []
  const seen = new Set()
  async function collect(name, from) {
    if (name.startsWith('@graphora/')) return
    let current = from
    let source
    while (true) {
      try {
        source = await realpath(path.join(current, 'node_modules', name))
        break
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
        const parent = path.dirname(current)
        if (parent === current)
          throw new Error(`Missing installed dependency ${name} from ${from}`)
        current = parent
      }
    }
    const manifest = JSON.parse(
      await readFile(path.join(source, 'package.json'), 'utf8')
    )
    const identity = `${manifest.name}@${manifest.version}`
    if (seen.has(identity)) return
    seen.add(identity)
    run(
      'pnpm',
      ['--config.ignore-scripts=true', 'pack', '--pack-destination', packs],
      source
    )
    externalSources.push({
      name,
      version: manifest.version,
      source,
      packageJsonSha256: createHash('sha256')
        .update(await readFile(path.join(source, 'package.json')))
        .digest('hex')
    })
    for (const child of Object.keys(manifest.dependencies ?? {}))
      await collect(child, source)
  }
  for (const name of Object.keys(dependencies)) await collect(name, root)
  for (const manifest of packages) {
    const source = path.join(root, 'packages', manifest.name.split('/')[1])
    for (const name of Object.keys(manifest.dependencies ?? {}))
      await collect(name, source)
  }
  const overrides = {}
  const packedManifests = []
  for (const filename of await readdir(packs)) {
    const absolute = path.join(packs, filename)
    const packed = JSON.parse(
      run('tar', ['-xOf', absolute, 'package/package.json'])
    )
    packedManifests.push(packed)
    const files = new Set(run('tar', ['-tf', absolute]).trim().split('\n'))
    if (packed.name.startsWith('@graphora/')) {
      inspectGraphoraArtifact(packed, files)
    }
    dependencies[packed.name] = `file:${absolute}`
    assert.ok(
      !overrides[packed.name],
      `Multiple installed versions need explicit handling: ${packed.name}`
    )
    overrides[packed.name] = `file:${absolute}`
    const bytes = await readFile(absolute)
    artifacts.push({
      name: packed.name,
      version: packed.version,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex')
    })
  }
  const versionChecks = validateArtifactVersions(packedManifests)
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies
    })
  )
  await writeFile(
    path.join(consumer, 'pnpm-workspace.yaml'),
    JSON.stringify({ packages: ['.'], overrides })
  )
  run('pnpm', ['install', '--offline', '--ignore-scripts'], consumer)
  await copyFile(
    path.join(root, 'scripts/artifact-consumer.mjs'),
    path.join(consumer, 'consumer.mjs')
  )
  const oldNames = process.env.GRAPHORA_CONSUMER_PACKAGES
  process.env.GRAPHORA_CONSUMER_PACKAGES = JSON.stringify(
    packages.map(({ name }) => name)
  )
  let result
  const freshImports = []
  let windowProbe
  let adversarialWindow
  try {
    for (const { name } of packages)
      freshImports.push(
        JSON.parse(run(process.execPath, ['consumer.mjs', name], consumer))
      )
    result = JSON.parse(run(process.execPath, ['consumer.mjs'], consumer))
    process.env.GRAPHORA_WINDOW_PROBE = 'undefined'
    windowProbe = JSON.parse(
      run(process.execPath, ['consumer.mjs', '@graphora/layouts'], consumer)
    )
    assert.ok(
      windowProbe.windowReads > 0,
      'Window feature probe positive control was not reached'
    )
    process.env.GRAPHORA_WINDOW_PROBE = 'throw'
    try {
      run(process.execPath, ['consumer.mjs', '@graphora/layouts'], consumer)
      throw new Error('Expected adversarial getter incompatibility')
    } catch (error) {
      assert.match(String(error.stderr), /Adversarial window getter/)
      adversarialWindow = 'incompatible: d3-timer typeof window feature probe'
    }
  } finally {
    delete process.env.GRAPHORA_WINDOW_PROBE
    if (oldNames === undefined) delete process.env.GRAPHORA_CONSUMER_PACKAGES
    else process.env.GRAPHORA_CONSUMER_PACKAGES = oldNames
  }
  await writeFile(
    path.join(consumer, 'consumer.ts'),
    `import { createGraphStore } from '@graphora/core';\nimport { shortestPath } from '@graphora/analytics';\nimport { createForceLayout } from '@graphora/layouts';\nimport { Graph } from '@graphora/react';\nimport { createElement } from 'react';\nimport { renderToString } from 'react-dom/server';\nconst snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot();\nconst positions = createForceLayout().run(snapshot).positions;\nconst path: readonly (string | number)[] | null = shortestPath(snapshot, 'a', 'a');\nrenderToString(createElement(Graph, { graph: { nodes: [] } }));\nconsole.log(positions, path);\n`
  )
  run(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--noEmit',
      '--strict',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      '--target',
      'ES2022',
      'consumer.ts'
    ],
    consumer
  )
  const report = {
    schemaVersion: 1,
    revision: run('git', ['rev-parse', 'HEAD']).trim(),
    sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
    lockfileSha256: createHash('sha256')
      .update(await readFile(path.join(root, 'pnpm-lock.yaml')))
      .digest('hex'),
    node: process.version,
    packageManager: run('pnpm', ['--version']).trim(),
    artifacts,
    versionChecks,
    externalSources,
    result,
    freshImports,
    windowProbe,
    adversarialWindow,
    types: {
      status: 'passed',
      arguments: [
        '--noEmit',
        '--strict',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--target',
        'ES2022'
      ],
      skipLibCheck: false,
      lib: 'TypeScript defaults include DOM; not a DOM-free declaration contract'
    },
    registry: 'no consumer registry fallback',
    serverExport: 'not tested or provided by this check'
  }
  if (process.argv[2])
    await writeFile(
      path.resolve(process.argv[2]),
      `${JSON.stringify(report, null, 2)}\n`
    )
  log(JSON.stringify(report, null, 2))
} finally {
  await rm(work, { recursive: true, force: true })
}
