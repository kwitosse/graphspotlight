import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { noticesForModules } from '../../scripts/bundle-notices.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const destination = path.join(root, 'packages/export-browser/dist')
const result = await build({
  absWorkingDir: root,
  entryPoints: ['packages/export-browser/dist/browser-entry.js'],
  outfile: path.join(destination, 'browser-bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  tsconfigRaw: { compilerOptions: { target: 'ES2022' } },
  // Worker URLs are unreachable: this scene only exposes preserve/circular and
  // forbids workers in CSP. No unsupported import.meta capability is advertised.
  define: { 'import.meta.url': '"about:blank"' },
  target: 'es2022',
  sourcemap: false,
  minify: true,
  legalComments: 'eof',
  metafile: true,
  logLevel: 'warning'
})
const inputs = Object.values(result.metafile.outputs).flatMap((output) =>
  Object.entries(output.inputs)
    .filter(([, item]) => item.bytesInOutput > 0)
    .map(([input]) => path.resolve(root, input))
)
const notices = await noticesForModules(inputs)
const pieces = [
  Buffer.from('Bundled third-party licenses retain their original terms.\n')
]
for (const item of notices) {
  pieces.push(Buffer.from(`\n===== ${item.name}@${item.version} =====\n`))
  for (const text of item.texts)
    pieces.push(
      Buffer.from(`\n--- ${text.name}; sha256=${text.sha256} ---\n`),
      text.bytes,
      Buffer.from('\n')
    )
}
await writeFile(
  path.join(destination, 'BUNDLED-NOTICES.txt'),
  Buffer.concat(pieces)
)
await writeFile(
  path.join(destination, 'BUNDLED-MODULES.json'),
  JSON.stringify(
    notices.map(({ name, version, license, texts }) => ({
      name,
      version,
      license,
      files: texts.map(({ name, bytes, sha256 }) => ({
        name,
        bytes: bytes.length,
        sha256
      }))
    })),
    null,
    2
  ) + '\n'
)
const assets = {}
for (const file of [
  'browser-bundle.js',
  'BUNDLED-NOTICES.txt',
  'BUNDLED-MODULES.json'
]) {
  const bytes = await readFile(path.join(destination, file))
  assets[file] = {
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex')
  }
}
await writeFile(
  path.join(destination, 'export-assets.json'),
  `${JSON.stringify(assets, null, 2)}\n`
)
