import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { URL } from 'node:url'
import path from 'node:path'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const evidenceHash =
  '17f1cfa95284aacaf064c34dfd953c7de2a7f2a9a9f10e36a381fd7cccd56096'
const licenseHash =
  '262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a'

/** Only the reviewed, byte-pinned VitePress 1.6.4 Inter 4.0 assets. */
export async function interNoticesForAssets(assets, vitepressVersion) {
  const root = new URL(
    '../third-party-licenses/inter-4.0-vitepress-1.6.4/',
    import.meta.url
  )
  const evidence = await readFile(new URL('provenance.json', root))
  if (sha256(evidence) !== evidenceHash)
    throw new Error('Pinned Inter font provenance integrity mismatch.')
  const provenance = JSON.parse(evidence.toString('utf8'))
  const known = new Map(provenance.fonts.map((font) => [font.sha256, font]))
  const matches = []
  for (const asset of assets) {
    if (!asset.fileName.toLowerCase().endsWith('.woff2')) continue
    const namedInter = /^inter[-.]/i.test(path.basename(asset.fileName))
    if (typeof asset.source === 'string') {
      if (namedInter)
        throw new Error(`Unverified Inter font bytes: ${asset.fileName}`)
      continue
    }
    const bytes = Buffer.from(asset.source)
    const hash = sha256(bytes),
      original = known.get(hash)
    if (!original || bytes.length !== original.bytes) {
      if (namedInter)
        throw new Error(`Unverified Inter font bytes: ${asset.fileName}`)
      continue
    }
    matches.push({
      fileName: asset.fileName,
      bytes: bytes.length,
      sha256: hash,
      originalName: original.name,
      gitBlobSha1: original.gitBlobSha1,
      source: `https://github.com/vuejs/vitepress/blob/${provenance.supplier.commit}/${provenance.supplier.directory}/${original.name}`
    })
  }
  if (matches.length === 0) return null
  if (vitepressVersion !== '1.6.4')
    throw new Error(
      `Unreviewed VitePress Inter font supplier version: ${vitepressVersion}`
    )
  const license = await readFile(new URL('LICENSE.txt', root))
  if (license.length !== 4380 || sha256(license) !== licenseHash)
    throw new Error('Pinned Inter license integrity mismatch.')
  return {
    notice: Buffer.concat([
      Buffer.from(
        'Inter font assets retain their original SIL Open Font License 1.1. Graphora MIT and VitePress MIT do not relicense these fonts.\n\n'
      ),
      license
    ]),
    inventory: {
      schemaVersion: 1,
      family: 'Inter',
      fontVersion: '4.0',
      license: 'OFL-1.1',
      supplier: provenance.supplier,
      upstreamLicense: provenance.upstream,
      assets: matches.sort((a, b) => a.fileName.localeCompare(b.fileName))
    }
  }
}

/** Explicit docs-only plugin; no font replacement, source scan or build-time network. */
export function vitepressInterNotices() {
  return {
    name: 'graphora-vitepress-inter-notices',
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const assets = Object.values(bundle).filter(
          (item) =>
            item.type === 'asset' &&
            item.fileName.toLowerCase().endsWith('.woff2')
        )
        if (assets.length === 0) return
        const manifest = JSON.parse(
          await readFile(
            new URL('../node_modules/vitepress/package.json', import.meta.url),
            'utf8'
          )
        )
        if (manifest.name !== 'vitepress')
          throw new Error('Unreviewed Inter font supplier package.')
        const result = await interNoticesForAssets(assets, manifest.version)
        if (!result) return
        this.emitFile({
          type: 'asset',
          fileName: 'THIRD_PARTY_FONT_NOTICES.txt',
          source: result.notice
        })
        this.emitFile({
          type: 'asset',
          fileName: 'third-party-fonts.json',
          source: JSON.stringify(result.inventory, null, 2) + '\n'
        })
      }
    }
  }
}
