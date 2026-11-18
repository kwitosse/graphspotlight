import { expect, it } from 'vitest'
import {
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { build, type Plugin } from 'vite'
import { bundleNotices } from '../scripts/bundle-notices.mjs'
import { pinnedPackageLicense } from '../scripts/pinned-package-license.mjs'

it.each(['split', 'combined', 'dynamic'] as const)(
  'attributes external extracted CSS with zero JavaScript bytes (%s)',
  async (mode) => {
    const root = await mkdtemp(path.join(tmpdir(), 'graphora-css-notices-'))
    const license =
      'CSS-only third-party license fixture\r\nAll original terms retained.\r\n'
    try {
      const folder = path.join(root, 'node_modules/css-notice-fixture')
      await mkdir(folder, { recursive: true })
      await writeFile(
        path.join(folder, 'package.json'),
        JSON.stringify({
          name: 'css-notice-fixture',
          version: '1.2.3',
          license: 'MIT',
          exports: { './style.css': './style.css' }
        })
      )
      await writeFile(path.join(folder, 'LICENSE'), license)
      await writeFile(
        path.join(folder, 'style.css'),
        '.css-notice-proof { --upstream-origin: css-only; color: #123456 }'
      )
      await writeFile(
        path.join(root, 'index.html'),
        '<script type="module" src="/main.js"></script>'
      )
      await writeFile(
        path.join(root, 'main.js'),
        (mode === 'dynamic'
          ? "import('css-notice-fixture/style.css');"
          : "import 'css-notice-fixture/style.css';") +
          "globalThis.cssNoticeProof = 'actual-js';"
      )
      let included: boolean | undefined,
        jsBytes = -1
      const inspect: Plugin = {
        name: 'inspect-css-proof',
        generateBundle(_options, bundle) {
          const id = [...this.getModuleIds()].find((id) =>
            id.endsWith('/css-notice-fixture/style.css')
          )!
          included = this.getModuleInfo(id)!.isIncluded
          jsBytes = Object.values(bundle)
            .filter((item) => item.type === 'chunk')
            .reduce(
              (sum, chunk) => sum + (chunk.modules[id]?.renderedLength ?? 0),
              0
            )
        }
      }
      const result = await build({
        configFile: false,
        root,
        logLevel: 'silent',
        plugins: [bundleNotices(), inspect],
        build: { cssCodeSplit: mode !== 'combined' }
      })
      if (Array.isArray(result) || !('output' in result))
        throw new Error('Expected one Vite output.')
      const css = result.output.find(
        (item) => item.type === 'asset' && item.fileName.endsWith('.css')
      )!
      expect(css).toBeDefined()
      expect('source' in css && String(css.source)).toMatch(
        /--upstream-origin:\s*css-only/
      )
      expect(included).toBe(true)
      expect(jsBytes).toBe(0)
      const index = JSON.parse(
        await readFile(path.join(root, 'dist/third-party-modules.json'), 'utf8')
      )
      expect(index).toEqual([
        expect.objectContaining({
          name: 'css-notice-fixture',
          version: '1.2.3',
          license: 'MIT'
        })
      ])
      expect(
        await readFile(path.join(root, 'dist/THIRD_PARTY_NOTICES.txt'), 'utf8')
      ).toContain(license)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
)

it('does not attribute an unused inline stylesheet just because other CSS is emitted', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-css-inline-'))
  try {
    const folder = path.join(root, 'node_modules/unused-css-fixture')
    await mkdir(folder, { recursive: true })
    await writeFile(
      path.join(folder, 'package.json'),
      JSON.stringify({
        name: 'unused-css-fixture',
        version: '1.0.0',
        exports: { './style.css': './style.css' }
      })
    )
    // Deliberately no LICENSE: an erroneous inventory visit must fail the build.
    await writeFile(
      path.join(folder, 'style.css'),
      '.unused-css-fixture { color: red }'
    )
    await writeFile(path.join(root, 'local.css'), '.local-css { color: blue }')
    await writeFile(
      path.join(root, 'index.html'),
      '<script type="module" src="/main.js"></script>'
    )
    await writeFile(
      path.join(root, 'main.js'),
      "import unused from 'unused-css-fixture/style.css?inline'; import './local.css'; globalThis.inlineProof = 'retained-js';"
    )
    const result = await build({
      configFile: false,
      root,
      logLevel: 'silent',
      plugins: [bundleNotices()]
    })
    if (Array.isArray(result) || !('output' in result))
      throw new Error('Expected one Vite output.')
    const output = result.output
      .map((item) => (item.type === 'chunk' ? item.code : String(item.source)))
      .join('\n')
    expect(output).toContain('local-css')
    expect(output).not.toContain('unused-css-fixture')
    expect(
      JSON.parse(
        await readFile(path.join(root, 'dist/third-party-modules.json'), 'utf8')
      )
    ).toEqual([])
    await writeFile(
      path.join(root, 'main.js'),
      "import 'unused-css-fixture/style.css'; globalThis.inlineProof = 'retained-js';"
    )
    await expect(
      build({
        configFile: false,
        root,
        logLevel: 'silent',
        plugins: [bundleNotices()]
      })
    ).rejects.toThrow(
      'Missing upstream license text for unused-css-fixture@1.0.0'
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('attributes real DocSearch CSS using byte-verified upstream license text from its exact release', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-docsearch-css-'))
  try {
    const require = createRequire(
      await realpath(
        new URL('../node_modules/vitepress/package.json', import.meta.url)
      )
    )
    const css = require.resolve('@docsearch/css')
    const folder = path.dirname(path.dirname(css))
    const manifest = JSON.parse(
      await readFile(path.join(folder, 'package.json'), 'utf8')
    )
    expect(manifest.license).toBe('MIT')
    expect(await readFile(css, 'utf8')).toContain(
      'MIT License | © Algolia, Inc. and contributors'
    )
    await writeFile(
      path.join(root, 'index.html'),
      '<script type="module" src="/main.js"></script>'
    )
    await writeFile(
      path.join(root, 'main.js'),
      `import ${JSON.stringify(css)}; globalThis.docsearchCssProof = true;`
    )
    const result = await build({
      configFile: false,
      root,
      logLevel: 'silent',
      plugins: [bundleNotices()]
    })
    if (Array.isArray(result) || !('output' in result))
      throw new Error('Expected one Vite output.')
    expect(
      result.output.some(
        (item) =>
          item.type === 'asset' &&
          item.fileName.endsWith('.css') &&
          String(item.source).includes('DocSearch')
      )
    ).toBe(true)
    const index = JSON.parse(
      await readFile(path.join(root, 'dist/third-party-modules.json'), 'utf8')
    )
    expect(index).toEqual([
      expect.objectContaining({
        name: '@docsearch/css',
        version: manifest.version,
        files: [
          expect.objectContaining({
            sha256:
              '1e605499213e06118cc81abc00b32bbb33ead185d9b0e190f2662588e8806f02',
            provenance: expect.objectContaining({
              commit: 'a425f6f4e5714e9454ea172dc5ada5e4a0da27af'
            })
          })
        ]
      })
    ])
    const license = await readFile(
      new URL(
        '../third-party-licenses/docsearch-css-3.8.2/LICENSE',
        import.meta.url
      )
    )
    expect(
      createHash('sha1')
        .update(`blob ${license.length}\0`)
        .update(license)
        .digest('hex')
    ).toBe('78f811663b829b603f9abd9473a07a38b00d016f')
    expect(
      (
        await readFile(path.join(root, 'dist/THIRD_PARTY_NOTICES.txt'))
      ).includes(license)
    ).toBe(true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('never fabricates an MIT license for unknown, changed-version, changed-manifest or changed-license packages', async () => {
  const require = createRequire(
    await realpath(
      new URL('../node_modules/vitepress/package.json', import.meta.url)
    )
  )
  const css = require.resolve('@docsearch/css')
  const original = await readFile(
    path.join(path.dirname(path.dirname(css)), 'package.json')
  )
  const manifest = JSON.parse(original.toString('utf8'))
  expect(await pinnedPackageLicense(manifest, original)).not.toBeNull()
  for (const changed of [
    { ...manifest, name: 'unknown' },
    { ...manifest, version: '3.8.3' },
    { ...manifest, license: 'Apache-2.0' }
  ])
    expect(await pinnedPackageLicense(changed, original)).toBeNull()
  expect(
    await pinnedPackageLicense(
      manifest,
      Buffer.concat([original, Buffer.from(' ')])
    )
  ).toBeNull()
})
