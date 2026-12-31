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
    captureArtifactFiles = false,
    sdkTarballDirectory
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
    // The site build compiles clean packages once and reads them in parallel.
    if (
      sdkTarballDirectory === undefined &&
      process.env.GRAPHORA_PACKAGES_BUILT !== '1'
    ) {
      run('pnpm', ['clean'])
      run('pnpm', ['build'])
    }
    const workspace = JSON.parse(
      await readFile(path.join(root, 'package.json'), 'utf8')
    )
    const packs = path.join(work, 'packs')
    const sdkPacks = sdkTarballDirectory ?? path.join(work, 'sdk-packs')
    await mkdir(packs)
    if (sdkTarballDirectory === undefined) await mkdir(sdkPacks)
    const packages = []
    for (const folder of (await readdir(path.join(root, 'packages'))).sort()) {
      const source = path.join(root, 'packages', folder)
      const manifest = JSON.parse(
        await readFile(path.join(source, 'package.json'), 'utf8')
      )
      if (sdkTarballDirectory === undefined)
        run('pnpm', ['pack', '--pack-destination', sdkPacks], source)
      packages.push(manifest)
    }
    const sdkFiles = await readdir(sdkPacks)
    const expected = new Map(
      packages.map(({ name, version }) => [name, version])
    )
    const packedSdk = new Map()
    for (const file of sdkFiles) {
      const absolute = path.resolve(sdkPacks, file)
      const manifest = JSON.parse(
        run('tar', ['-xOf', absolute, 'package/package.json'])
      )
      assert.ok(
        expected.has(manifest.name),
        `Unexpected SDK tarball: ${manifest.name}`
      )
      assert.equal(
        manifest.version,
        expected.get(manifest.name),
        `${manifest.name}: wrong tarball version`
      )
      assert.ok(
        !packedSdk.has(manifest.name),
        `Duplicate SDK tarball: ${manifest.name}`
      )
      packedSdk.set(manifest.name, { absolute, manifest })
    }
    const missing = [...expected.keys()].filter((name) => !packedSdk.has(name))
    assert.deepEqual(missing, [], `Missing SDK tarballs: ${missing.join(', ')}`)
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
            throw new Error(
              `Missing installed dependency ${name} from ${from}`,
              { cause: error }
            )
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
    const tarballs = [...packedSdk.values()]
    for (const filename of await readdir(packs)) {
      const absolute = path.join(packs, filename)
      tarballs.push({
        absolute,
        manifest: JSON.parse(
          run('tar', ['-xOf', absolute, 'package/package.json'])
        )
      })
    }
    for (const { absolute, manifest: packed } of tarballs) {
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
    async function installConsumer(directory, names) {
      if (
        names !== undefined &&
        (!Array.isArray(names) ||
          names.some(
            (name) =>
              typeof name !== 'string' || !Object.hasOwn(dependencies, name)
          ))
      )
        throw new TypeError(
          'Consumer dependencies must name available packed artifacts.'
        )
      const consumer = path.join(work, directory)
      await mkdir(consumer)
      await writeFile(
        path.join(consumer, 'package.json'),
        JSON.stringify({
          private: true,
          type: 'module',
          // Corepack resolves the version from this isolated project, outside the workspace.
          ...(packageManager === 'pnpm'
            ? { packageManager: workspace.packageManager }
            : {}),
          dependencies:
            names === undefined
              ? dependencies
              : Object.fromEntries(
                  names.map((name) => [name, dependencies[name]])
                ),
          ...(packageManager === 'npm' && names !== undefined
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
      run(packageManager, installArgs, consumer)
      return { consumer, installation }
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
    const primary = await installConsumer('consumer', consumerDependencies)

    return await use({
      ...primary,
      installConsumer,
      run,
      packages,
      artifacts,
      externalSources,
      versionChecks,
      externalPacking
    })
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
