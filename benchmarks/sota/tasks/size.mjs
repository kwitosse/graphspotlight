// Download size of one component, and the gzip size of each package.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { gzipSync } from 'node:zlib'

export async function run() {
  const { measureBundleSizes } =
    await import('../../../scripts/bundle-size.mjs')
  const root = fileURLToPath(new URL('../../../packages', import.meta.url))
  const packages = {}
  for (const name of readdirSync(root)) {
    const dist = path.join(root, name, 'dist')
    if (!statSync(dist, { throwIfNoEntry: false })) continue
    let bytes = 0
    for (const file of readdirSync(dist, { recursive: true }))
      if (/\.m?js$/.test(file))
        bytes += gzipSync(readFileSync(path.join(dist, file))).length
    packages[name] = bytes / 1000
  }
  return { bundles: await measureBundleSizes(), packages }
}
