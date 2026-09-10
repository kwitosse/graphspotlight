import { spawnSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { inflateSync } from 'node:zlib'

const assets = ['hierarchy', 'navigation', 'search'].map(
  (name) => `docs/api/reference/assets/${name}.js`
)
const previous = await Promise.all(assets.map((file) => readFile(file, 'utf8')))
const generated = spawnSync('pnpm', ['docs:api'], { stdio: 'inherit' })
if (generated.error) throw generated.error
if (generated.status !== 0) process.exit(generated.status ?? 1)

// TypeDoc embeds zlib-compressed data. Node/zlib versions can produce different
// bytes for identical data; preserve prior bytes only when both wrapper and
// decompressed content match exactly. Real documentation changes still fail.
function unpack(source) {
  const match = /^(window\.\w+Data = ")([A-Za-z0-9+/=]+)(";?\s*)$/.exec(source)
  if (!match) return undefined
  return {
    wrapper: match[1] + match[3],
    data: inflateSync(globalThis.Buffer.from(match[2], 'base64'))
  }
}

for (const [index, file] of assets.entries()) {
  const current = await readFile(file, 'utf8')
  const before = unpack(previous[index])
  const after = unpack(current)
  if (
    before &&
    after &&
    before.wrapper === after.wrapper &&
    before.data.equals(after.data)
  ) {
    await writeFile(file, previous[index])
  }
}
const checked = spawnSync(
  'git',
  [
    'diff',
    '--exit-code',
    '--',
    'docs/api/reference',
    'docs/api/README.md',
    'typedoc.json',
    'package.json',
    'pnpm-lock.yaml'
  ],
  { stdio: 'inherit' }
)
if (checked.error) throw checked.error
process.exit(checked.status ?? 1)
