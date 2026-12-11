import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import {
  mitLicense,
  packageMetadata,
  repositoryMetadataFields
} from './package-metadata.mjs'

/** Apply approved metadata to discovered packages, including newly integrated ones. */
export async function applyPackageMetadata(root) {
  const changed = []
  for (const entry of (
    await readdir(path.join(root, 'packages'), { withFileTypes: true })
  ).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const directory = path.join(root, 'packages', entry.name)
    const manifestFile = path.join(directory, 'package.json')
    let source
    try {
      source = await readFile(manifestFile, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') continue
      throw error
    }
    const manifest = JSON.parse(source)
    if (manifest.name !== `@graphspotlight/${entry.name}`)
      throw new Error(`Unexpected package identity: ${entry.name}`)
    let existing
    try {
      existing = await readFile(path.join(directory, 'LICENSE'), 'utf8')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    if (existing !== undefined && existing !== mitLicense)
      throw new Error(
        `Refusing to replace a different license: ${manifest.name}`
      )
    for (const field of repositoryMetadataFields) delete manifest[field]
    Object.assign(manifest, packageMetadata(entry.name))
    manifest.files = [...new Set([...(manifest.files ?? []), 'LICENSE'])]
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
    await writeFile(path.join(directory, 'LICENSE'), mitLicense)
    changed.push(manifest.name)
  }
  return changed
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  process.stdout.write(JSON.stringify(await applyPackageMetadata(root)) + '\n')
}
