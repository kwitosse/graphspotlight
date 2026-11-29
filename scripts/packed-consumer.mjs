import assert from 'node:assert/strict'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtemp,
  readdir,
  readFile,
  writeFile,
  mkdir,
  rm,
  realpath
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  inspectGraphoraArtifact,
  validateArtifactVersions
} from './artifact-inspection.mjs'

/** Shared build/pack/offline install ownership for import and real-export consumers. */
export async function withPackedConsumer(
  root,
  use,
  {
    extraDependencies = [],
    packageManager = 'pnpm',
    npmPackedDependencies = [],
    consumerDependencies,
    captureArtifactFiles = false
  } = {}
) {
  if (packageManager !== 'pnpm' && packageManager !== 'npm')
    throw new TypeError('Consumer packageManager must be npm or pnpm.')
  if (
    !Array.isArray(npmPackedDependencies) ||
    npmPackedDependencies.some((name) => typeof name !== 'string')
  )
    throw new TypeError('npmPackedDependencies must contain package names.')
  const npmPacked = new Set(npmPackedDependencies)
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
    const workspace = JSON.parse(
      await readFile(path.join(root, 'package.json'), 'utf8')
    )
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
    const seeds = [
      'react',
      'react-dom',
      '@types/react',
      '@types/react-dom',
      'typescript'
    ]
      .map((name) => ({ name, from: root }))
      .concat(extraDependencies)
    const externalSources = []
    const seen = new Set()
    async function collect(name, from) {
      if (name.startsWith('@graphspotlight/')) return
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
      const externalPackageManager = npmPacked.has(manifest.name)
        ? 'npm'
        : 'pnpm'
      run(
        externalPackageManager,
        externalPackageManager === 'pnpm'
          ? [
              '--config.ignore-scripts=true',
              'pack',
              '--pack-destination',
              packs
            ]
          : [
              'pack',
              '--offline',
              '--ignore-scripts',
              '--pack-destination',
              packs,
              '--cache',
              path.join(work, 'npm-pack-cache')
            ],
        source
      )
      externalSources.push({
        name,
        version: manifest.version,
        source,
        packing: externalPackageManager,
        packageJsonSha256: createHash('sha256')
          .update(await readFile(path.join(source, 'package.json')))
          .digest('hex')
      })
      for (const child of Object.keys(manifest.dependencies ?? {}))
        await collect(child, source)
    }
    for (const { name, from = root } of seeds) await collect(name, from)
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
      if (packed.name.startsWith('@graphspotlight/')) {
        inspectGraphoraArtifact(packed, files, (file) =>
          run('tar', ['-xOf', absolute, file])
        )
      }
      dependencies[packed.name] = `file:${absolute}`
      assert.ok(
        !overrides[packed.name],
        `Multiple installed versions need explicit handling: ${packed.name}`
      )
      overrides[packed.name] = `file:${absolute}`
      const bytes = await readFile(absolute)
      const assetHashes = []
      if (captureArtifactFiles && packed.name.startsWith('@graphspotlight/')) {
        for (const file of [...files].sort()) {
          if (file.endsWith('/')) continue
          const content = execFileSync('tar', ['-xOf', absolute, file], {
            maxBuffer: 16 * 1024 * 1024
          })
          assetHashes.push({
            path: file,
            bytes: content.length,
            sha256: createHash('sha256').update(content).digest('hex')
          })
        }
      }
      artifacts.push({
        name: packed.name,
        version: packed.version,
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        ...(captureArtifactFiles && packed.name.startsWith('@graphspotlight/')
          ? { files: assetHashes }
          : {})
      })
    }
    const versionChecks = validateArtifactVersions(packedManifests)
    if (
      consumerDependencies !== undefined &&
      (!Array.isArray(consumerDependencies) ||
        consumerDependencies.some(
          (name) =>
            typeof name !== 'string' || !Object.hasOwn(dependencies, name)
        ))
    )
      throw new TypeError(
        'Consumer dependencies must name available packed artifacts.'
      )
    const directDependencies =
      consumerDependencies === undefined
        ? dependencies
        : Object.fromEntries(
            consumerDependencies.map((name) => [name, dependencies[name]])
          )
    await writeFile(
      path.join(consumer, 'package.json'),
      JSON.stringify({
        private: true,
        type: 'module',
        // Corepack resolves the version from this isolated project, outside the workspace.
        ...(packageManager === 'pnpm'
          ? { packageManager: workspace.packageManager }
          : {}),
        dependencies: directDependencies,
        ...(packageManager === 'npm' && consumerDependencies !== undefined
          ? { overrides }
          : {})
      })
    )
    let installArgs
    if (packageManager === 'pnpm') {
      await writeFile(
        path.join(consumer, 'pnpm-workspace.yaml'),
        JSON.stringify({ packages: ['.'], overrides })
      )
      installArgs = ['install', '--offline', '--ignore-scripts']
    } else {
      installArgs = [
        'install',
        '--offline',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--cache',
        path.join(work, 'npm-cache')
      ]
    }
    const installation = {
      packageManager,
      version: run(packageManager, ['--version'], consumer).trim(),
      args: installArgs
    }
    const externalPacking = {
      npmPackedDependencies: [...npmPacked],
      versions: {
        pnpm: run('pnpm', ['--version']).trim(),
        ...(npmPacked.size === 0
          ? {}
          : { npm: run('npm', ['--version']).trim() })
      }
    }
    run(packageManager, installArgs, consumer)

    return await use({
      consumer,
      run,
      packages,
      artifacts,
      externalSources,
      versionChecks,
      installation,
      externalPacking
    })
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
