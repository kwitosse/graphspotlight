import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPackage } from '../scripts/create-package.mjs'

const roots: string[] = []

it('lets CommonJS and unknown tools resolve every published entry point', async () => {
  const packages = new URL('../packages/', import.meta.url)
  for (const name of await readdir(packages)) {
    const manifest = JSON.parse(
      await readFile(new URL(`${name}/package.json`, packages), 'utf8')
    )
    for (const [entry, conditions] of Object.entries<Record<string, string>>(
      manifest.exports
    )) {
      const names = Object.keys(conditions)
      expect(names[0], name + entry).toBe('types')
      expect(names.at(-1), name + entry).toBe('default')
      expect(conditions.default, name + entry).toBe(conditions.import)
      expect(names.includes('svelte'), name + entry).toBe(name === 'svelte')
    }
  }
})
async function workspace() {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-package-test-'))
  roots.push(root)
  await mkdir(path.join(root, 'packages/core'), { recursive: true })
  await writeFile(
    path.join(root, 'packages/core/package.json'),
    JSON.stringify({ name: '@graphspotlight/core' })
  )
  await writeFile(path.join(root, 'packages/core/tsconfig.json'), '{}')
  await writeFile(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      files: [],
      references: [{ path: './packages/core' }],
      retained: true
    })
  )
  await writeFile(
    path.join(root, 'tsconfig.base.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        paths: { '@graphspotlight/core': ['packages/core/src/index.ts'] }
      }
    })
  )
  return root
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

describe('optional package scaffold', () => {
  it('previews without writes, then wires a package while preserving existing configuration', async () => {
    const root = await workspace()
    const before = await readFile(path.join(root, 'tsconfig.json'), 'utf8')
    const preview = await createPackage(root, 'adapter-test', {
      dependencies: ['core'],
      dryRun: true
    })
    expect(preview.files).toHaveLength(7)
    expect(await readdir(path.join(root, 'packages'))).toEqual(['core'])
    expect(await readFile(path.join(root, 'tsconfig.json'), 'utf8')).toBe(
      before
    )
    await createPackage(root, 'adapter-test', {
      dependencies: ['core', 'core']
    })
    const manifest = JSON.parse(
      await readFile(
        path.join(root, 'packages/adapter-test/package.json'),
        'utf8'
      )
    )
    expect(manifest.dependencies).toEqual({
      '@graphspotlight/core': 'workspace:*'
    })
    expect(Object.keys(manifest.exports)).toEqual(['.'])
    expect(manifest.license).toBe('MIT')
    expect(manifest.author).toBe('GraphSpotlight contributors')
    expect(
      await readFile(path.join(root, 'packages/adapter-test/LICENSE'), 'utf8')
    ).toContain('MIT License')
    expect(manifest).not.toHaveProperty('publishConfig')
    const config = JSON.parse(
      await readFile(path.join(root, 'tsconfig.json'), 'utf8')
    )
    expect(config.retained).toBe(true)
    expect(config.references).toEqual([
      { path: './packages/core' },
      { path: './packages/adapter-test' }
    ])
    const base = JSON.parse(
      await readFile(path.join(root, 'tsconfig.base.json'), 'utf8')
    )
    expect(base.compilerOptions.strict).toBe(true)
    expect(base.compilerOptions.paths['@graphspotlight/core']).toEqual([
      'packages/core/src/index.ts'
    ])
    expect(base.compilerOptions.paths['@graphspotlight/adapter-test']).toEqual([
      'packages/adapter-test/src/index.ts'
    ])
    const packageConfig = JSON.parse(
      await readFile(
        path.join(root, 'packages/adapter-test/tsconfig.json'),
        'utf8'
      )
    )
    expect(packageConfig.extends).toBe('../../tsconfig.packages.json')
  })

  it('refuses an existing package without overwriting its source or workspace', async () => {
    const root = await workspace()
    await createPackage(root, 'adapter-test')
    const source = path.join(root, 'packages/adapter-test/src/index.ts')
    await writeFile(source, 'application-owned source')
    const before = await readFile(path.join(root, 'tsconfig.json'), 'utf8')
    await expect(createPackage(root, 'adapter-test')).rejects.toThrow(
      'Refusing existing package'
    )
    expect(await readFile(source, 'utf8')).toBe('application-owned source')
    expect(await readFile(path.join(root, 'tsconfig.json'), 'utf8')).toBe(
      before
    )
  })

  it('rejects unsafe names, missing dependencies and stale aliases before any writes', async () => {
    const root = await workspace()
    const before = await readFile(path.join(root, 'tsconfig.json'), 'utf8')
    for (const name of [
      '../outside',
      'core',
      'plugins',
      '@graphspotlight/adapter-test'
    ])
      await expect(createPackage(root, name)).rejects.toThrow()
    await expect(
      createPackage(root, 'adapter-test', { dependencies: ['missing'] })
    ).rejects.toThrow()
    await expect(
      createPackage(root, 'adapter-test', { dependencies: ['../outside'] })
    ).rejects.toThrow()
    await writeFile(
      path.join(root, 'tsconfig.base.json'),
      JSON.stringify({
        compilerOptions: {
          paths: { '@graphspotlight/adapter-test': ['legacy.ts'] }
        }
      })
    )
    await expect(createPackage(root, 'adapter-test')).rejects.toThrow(
      'Refusing existing package wiring'
    )
    expect(await readdir(path.join(root, 'packages'))).toEqual(['core'])
    expect(await readFile(path.join(root, 'tsconfig.json'), 'utf8')).toBe(
      before
    )
  })
})
