import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { URL } from 'node:url'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const manifestHash =
  '5e6f8c09bf6ec4115fe5ffc10dde9d42aacaf612e523dfdab098d801636f1eb1'
const licenseHash =
  '1e605499213e06118cc81abc00b32bbb33ead185d9b0e190f2662588e8806f02'

/** Verify exact upstream bytes for published tarballs that omit their license. */
export async function pinnedPackageLicense(manifest, manifestBytes) {
  if (
    manifest.name === 'storybook' ||
    manifest.name.startsWith('@storybook/')
  ) {
    return storybookLicense(manifest, manifestBytes)
  }
  if (
    manifest.name !== '@docsearch/css' ||
    manifest.version !== '3.8.2' ||
    manifest.license !== 'MIT' ||
    sha256(manifestBytes) !== manifestHash
  )
    return null
  const root = new URL(
    '../third-party-licenses/docsearch-css-3.8.2/',
    import.meta.url
  )
  const bytes = await readFile(new URL('LICENSE', root))
  const provenance = JSON.parse(
    await readFile(new URL('provenance.json', root), 'utf8')
  )
  if (
    bytes.length !== 1088 ||
    sha256(bytes) !== licenseHash ||
    provenance.sha256 !== licenseHash ||
    provenance.packageManifest.sha256 !== manifestHash
  )
    throw new Error('Pinned DocSearch upstream license integrity mismatch.')
  return {
    name: 'upstream/algolia-docsearch-v3.8.2/LICENSE',
    bytes,
    sha256: licenseHash,
    provenance
  }
}

export async function storybookLicense(manifest, manifestBytes) {
  if (manifest.version !== '10.6.11' || manifest.license !== 'MIT') return null
  const root = new URL(
    '../third-party-licenses/storybook-10.6.11/',
    import.meta.url
  )
  const provenance = JSON.parse(
    await readFile(new URL('provenance.json', root), 'utf8')
  )
  if (provenance.packages[manifest.name] !== sha256(manifestBytes)) return null
  const bytes = await readFile(new URL('LICENSE', root))
  if (sha256(bytes) !== provenance.sha256)
    throw new Error('Pinned Storybook license integrity mismatch.')
  return {
    name: 'upstream/storybook/LICENSE',
    bytes,
    sha256: provenance.sha256,
    provenance
  }
}
