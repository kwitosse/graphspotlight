import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'

const packages = new URL('../../packages/', import.meta.url)

/** Resolve every package entry point to its built file. */
export async function workspaceAliases() {
  const aliases = []
  for (const folder of await readdir(packages)) {
    const base = new URL(`${folder}/`, packages)
    const manifest = JSON.parse(
      await readFile(new URL('package.json', base), 'utf8')
    )
    for (const [entry, target] of Object.entries(manifest.exports ?? {})) {
      const file = target.import ?? target.default
      if (typeof file !== 'string') continue
      aliases.push({
        find: new RegExp(`^${manifest.name}${entry.slice(1)}$`),
        replacement: fileURLToPath(new URL(file, base))
      })
    }
  }
  return aliases
}
