import { expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { build } from 'vite'
import {
  vitepressInterNotices,
  interNoticesForAssets
} from '../scripts/vitepress-inter-notices.mjs'

const root = new URL(
  '../third-party-licenses/inter-4.0-vitepress-1.6.4/',
  import.meta.url
)
const provenance = JSON.parse(
  await readFile(new URL('provenance.json', root), 'utf8')
)
const fontDirectory = path.resolve(
  'node_modules/vitepress/dist/client/theme-default/fonts'
)
const hash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex')

it.each([1, 14])(
  'notices exactly %s emitted, unchanged Inter fonts in a real Vite output',
  async (count) => {
    const directory = await mkdtemp(
      path.join(tmpdir(), 'graphora-font-notices-')
    )
    try {
      const fonts = provenance.fonts.slice(0, count)
      await writeFile(
        path.join(directory, 'index.html'),
        '<script type="module" src="/main.js"></script>'
      )
      await writeFile(
        path.join(directory, 'main.js'),
        fonts
          .map(
            (font: { name: string }, index: number) =>
              `import font${index} from ${JSON.stringify(path.join(fontDirectory, font.name) + '?url')};`
          )
          .join('\n') +
          `\nglobalThis.fontUrls=[${fonts.map((_font: unknown, index: number) => `font${index}`).join(',')}];`
      )
      const result = await build({
        configFile: false,
        root: directory,
        logLevel: 'silent',
        plugins: [vitepressInterNotices()],
        build: {
          assetsInlineLimit: 0,
          rollupOptions: {
            output: { assetFileNames: 'assets/[hash][extname]' }
          }
        }
      })
      if (Array.isArray(result) || !('output' in result))
        throw new Error('Expected one Vite output.')
      const inventory = JSON.parse(
        await readFile(
          path.join(directory, 'dist/third-party-fonts.json'),
          'utf8'
        )
      )
      expect(inventory).toMatchObject({
        family: 'Inter',
        fontVersion: '4.0',
        license: 'OFL-1.1',
        supplier: { package: 'vitepress', version: '1.6.4' }
      })
      expect(inventory.assets).toHaveLength(count)
      expect(
        inventory.assets.map((asset: { sha256: string }) => asset.sha256).sort()
      ).toEqual(fonts.map((font: { sha256: string }) => font.sha256).sort())
      for (const asset of inventory.assets) {
        const actual = await readFile(
          path.join(directory, 'dist', asset.fileName)
        )
        expect(hash(actual)).toBe(asset.sha256)
        expect(
          actual.equals(
            await readFile(path.join(fontDirectory, asset.originalName))
          )
        ).toBe(true)
        expect(
          createHash('sha1')
            .update(`blob ${actual.length}\0`)
            .update(actual)
            .digest('hex')
        ).toBe(asset.gitBlobSha1)
      }
      const license = await readFile(new URL('LICENSE.txt', root))
      expect(hash(license)).toBe(
        '262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a'
      )
      expect(
        createHash('sha1')
          .update(`blob ${license.length}\0`)
          .update(license)
          .digest('hex')
      ).toBe('9b2ca37b3ffc77391d8b2ebef4a974ef32bf46ea')
      const notice = await readFile(
        path.join(directory, 'dist/THIRD_PARTY_FONT_NOTICES.txt')
      )
      expect(notice.includes(license)).toBe(true)
      expect(notice.toString()).toContain(
        'Copyright (c) 2016 The Inter Project Authors'
      )
      expect(
        result.output.filter(
          (item) => item.type === 'asset' && item.fileName.endsWith('.woff2')
        )
      ).toHaveLength(count)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
)

it('does not emit an Inter inventory or OFL claim when the output has no fonts', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'graphora-no-fonts-'))
  try {
    await writeFile(
      path.join(directory, 'index.html'),
      '<script type="module" src="/main.js"></script>'
    )
    await writeFile(
      path.join(directory, 'main.js'),
      'globalThis.noFontProof = true;'
    )
    const result = await build({
      configFile: false,
      root: directory,
      logLevel: 'silent',
      plugins: [vitepressInterNotices()]
    })
    if (Array.isArray(result) || !('output' in result))
      throw new Error('Expected one Vite output.')
    expect(
      result.output.some(
        (item) =>
          item.fileName === 'third-party-fonts.json' ||
          item.fileName === 'THIRD_PARTY_FONT_NOTICES.txt'
      )
    ).toBe(false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

it('rejects unverified Inter bytes and supplier versions, without claiming unrelated families', async () => {
  const original = await readFile(
    path.join(fontDirectory, provenance.fonts[0].name)
  )
  const changed = Buffer.from(original)
  changed[changed.length - 1] ^= 1
  await expect(
    interNoticesForAssets(
      [{ fileName: 'assets/inter-modified.woff2', source: changed }],
      '1.6.4'
    )
  ).rejects.toThrow('Unverified Inter font bytes')
  await expect(
    interNoticesForAssets(
      [{ fileName: 'assets/renamed.woff2', source: original }],
      '1.6.5'
    )
  ).rejects.toThrow('Unreviewed VitePress')
  await expect(
    interNoticesForAssets(
      [
        {
          fileName: 'assets/other-family.woff2',
          source: Buffer.from([1, 2, 3])
        }
      ],
      '1.6.4'
    )
  ).resolves.toBeNull()
  const aliased = await interNoticesForAssets(
    [{ fileName: 'assets/renamed.woff2', source: original }],
    '1.6.4'
  )
  expect(aliased!.inventory.assets).toHaveLength(1)
  expect(aliased!.inventory.assets[0].originalName).toBe(
    provenance.fonts[0].name
  )
})
