import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { URL } from 'node:url'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const manifestHash =
  '5e6f8c09bf6ec4115fe5ffc10dde9d42aacaf612e523dfdab098d801636f1eb1'
const licenseHash =
  '1e605499213e06118cc81abc00b32bbb33ead185d9b0e190f2662588e8806f02'

/** One reviewed upstream omission, not a generic SPDX-to-license generator. */
export async function pinnedPackageLicense(manifest, manifestBytes) {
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
