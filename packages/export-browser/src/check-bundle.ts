import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const manifest = JSON.parse(
  await readFile(new URL('./export-assets.json', import.meta.url), 'utf8')
) as Record<string, { bytes: number; sha256: string }>
for (const file of [
  'browser-bundle.js',
  'BUNDLED-NOTICES.txt',
  'BUNDLED-MODULES.json'
]) {
  const bytes = await readFile(new URL(`./${file}`, import.meta.url))
  const expected = manifest[file]
  if (
    !expected ||
    expected.bytes !== bytes.byteLength ||
    expected.sha256 !== createHash('sha256').update(bytes).digest('hex')
  )
    throw new Error(`Missing or mismatched built export asset: ${file}`)
}
const cli = await stat(new URL('./cli.js', import.meta.url))
if (!cli.isFile() || cli.size === 0) throw new Error('Missing built export CLI')
