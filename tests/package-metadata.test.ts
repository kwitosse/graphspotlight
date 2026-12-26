import { describe, expect, it } from 'vitest'
import {
  readFile,
  readdir,
  mkdtemp,
  mkdir,
  writeFile,
  rm
} from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { build } from 'vite'
import {
  mitLicense,
  packageMetadata,
  unpublishedFiles
} from '../scripts/package-metadata.mjs'
import { noticesForModules, bundleNotices } from '../scripts/bundle-notices.mjs'
import { applyPackageMetadata } from '../scripts/apply-package-metadata.mjs'
import { packageSideEffects } from '../scripts/package-side-effects.mjs'

describe('approved scoped package metadata', () => {
  it('keeps every discovered package and local license consistent without granting publish permission', async () => {
    expect(await readFile('LICENSE', 'utf8')).toBe(mitLicense)
    for (const folder of await readdir('packages')) {
      try {
        await readFile(`packages/${folder}/package.json`)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
        throw error
      }
      const manifest = JSON.parse(
        await readFile(`packages/${folder}/package.json`, 'utf8')
      )
      expect(manifest).toMatchObject(packageMetadata(folder))
      expect(manifest.version).toBe('0.0.0')
      for (const field of [
        'publishConfig',
        'funding',
        'repository',
        'homepage',
        'bugs'
      ])
        expect(manifest).not.toHaveProperty(field)
      // Only the evidenced import-side-effect contract may be declared.
      expect(manifest.sideEffects).toEqual(packageSideEffects(folder))
      expect(manifest.files).toContain('LICENSE')
      expect(manifest.files).toEqual(expect.arrayContaining(unpublishedFiles))
      expect(await readFile(`packages/${folder}/LICENSE`, 'utf8')).toBe(
        mitLicense
      )
    }
    expect(packageMetadata('export-browser').description).toContain('PDF')
  })
  it('applies to newly integrated packages and refuses a foreign license', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'graphora-metadata-'))
    try {
      const folder = path.join(root, 'packages/export-browser')
      await mkdir(folder, { recursive: true })
      await writeFile(
        path.join(folder, 'package.json'),
        JSON.stringify({
          name: '@graphspotlight/export-browser',
          version: '0.0.0',
          repository: { url: 'https://example.invalid/owner/repo' },
          homepage: 'https://example.invalid/owner/repo#readme',
          bugs: { url: 'https://example.invalid/owner/repo/issues' },
          files: ['dist', 'dist/BUNDLED-NOTICES.txt']
        })
      )
      await applyPackageMetadata(root)
      const manifest = JSON.parse(
        await readFile(path.join(folder, 'package.json'), 'utf8')
      )
      expect(manifest.description).toContain('PDF')
      for (const field of ['repository', 'homepage', 'bugs'])
        expect(manifest).not.toHaveProperty(field)
      expect(manifest.files).toContain('dist/BUNDLED-NOTICES.txt')
      await writeFile(path.join(folder, 'LICENSE'), 'foreign license')
      await expect(applyPackageMetadata(root)).rejects.toThrow('Refusing')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('copies exact upstream bytes and rejects missing licenses', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'graphora-notices-'))
    try {
      const folder = path.join(root, 'node_modules/fixture')
      await mkdir(folder, { recursive: true })
      await writeFile(
        path.join(folder, 'package.json'),
        JSON.stringify({ name: 'fixture', version: '1.0.0', license: 'MIT' })
      )
      const id = path.join(folder, 'index.js')
      await expect(noticesForModules([id])).rejects.toThrow('Missing upstream')
      const bytes = new Uint8Array([76, 73, 67, 69, 78, 83, 69, 13, 10])
      await writeFile(path.join(folder, 'LICENSE'), bytes)
      await writeFile(id + '.LEGAL.txt', 'embedded dependency notice\r\n')
      const entries = await noticesForModules([id, id])
      expect(entries).toHaveLength(1)
      expect(new Uint8Array(entries[0].texts[0].bytes)).toEqual(bytes)
      expect(entries[0].texts[1].bytes.toString()).toBe(
        'embedded dependency notice\r\n'
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('ties the ELK source offer and original attribution to the exact input', async () => {
    const file = createRequire(import.meta.url).resolve(
      'elkjs/lib/elk.bundled.js'
    )
    const [elk] = await noticesForModules([file])
    const notice = elk.texts.find(
      (item: { name: string }) => item.name === 'SOURCE.txt'
    )
    const content = notice.bytes.toString('utf8')
    for (const expected of [
      '624ae90aa37110033a8af59c5ccbb292708b4317',
      '3aa3b9fb98d8f9a41285b3061cff5efe79ed2ba4',
      'Copyright (c) 2017 Kiel University and others.',
      'Copyright (c) 2021 Kiel University and others.',
      'emf-ecore-2.12.4-sources.jar',
      'web-worker-1.4.1.tgz'
    ])
      expect(content).toContain(expected)

    const root = await mkdtemp(path.join(tmpdir(), 'elk-notice-review-'))
    try {
      const folder = path.join(root, 'node_modules/elkjs')
      await mkdir(folder, { recursive: true })
      await writeFile(path.join(folder, 'LICENSE'), 'test')
      await writeFile(
        path.join(folder, 'package.json'),
        JSON.stringify({ name: 'elkjs', version: '0.12.1' })
      )
      const changed = path.join(folder, 'elk.bundled.js')
      await writeFile(changed, 'changed input')
      await expect(noticesForModules([changed])).rejects.toThrow(
        'Review the ELK source'
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('emits actual third-party attribution for main and worker bundles', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'graphora-notice-build-'))
    try {
      const force = createRequire(
        new URL('../packages/layouts/package.json', import.meta.url)
      )
        .resolve('d3-force')
        .replaceAll('\\', '/')
      await writeFile(
        path.join(root, 'index.html'),
        '<script type="module" src="/main.js"></script>'
      )
      await writeFile(
        path.join(root, 'main.js'),
        `import { forceSimulation } from '${force}'; globalThis.sim = forceSimulation([]).stop(); globalThis.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });`
      )
      await writeFile(
        path.join(root, 'worker.js'),
        `import { forceSimulation } from '${force}'; globalThis.sim = forceSimulation([]).stop();`
      )
      await build({
        configFile: false,
        root,
        logLevel: 'silent',
        plugins: [bundleNotices()],
        worker: { plugins: () => [bundleNotices({ worker: true })] }
      })
      const main = JSON.parse(
        await readFile(path.join(root, 'dist/third-party-modules.json'), 'utf8')
      )
      expect(main.map((item: { name: string }) => item.name)).toContain(
        'd3-force'
      )
      expect(main.map((item: { name: string }) => item.name)).toContain(
        'd3-timer'
      )
      const workers = await readdir(path.join(root, 'dist/third-party'))
      expect(workers).toHaveLength(1)
      const worker = JSON.parse(
        await readFile(
          path.join(
            root,
            'dist/third-party',
            workers[0],
            'third-party-modules.json'
          ),
          'utf8'
        )
      )
      expect(worker.map((item: { name: string }) => item.name)).toContain(
        'd3-force'
      )
      const original = await readFile(
        path.join(path.dirname(force), '../LICENSE')
      )
      for (const prefix of ['', `third-party/${workers[0]}/`]) {
        const notice = await readFile(
          path.join(root, 'dist', prefix, 'THIRD_PARTY_NOTICES.txt')
        )
        expect(notice.includes(original)).toBe(true)
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 15000)
})
