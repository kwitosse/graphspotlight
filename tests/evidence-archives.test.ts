import { afterEach, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  copyEvidenceArchives,
  verifyEvidenceArchives
} from '../scripts/evidence-archives.mjs'

const temporary: string[] = []
afterEach(async () => {
  await Promise.all(
    temporary
      .splice(0)
      .map((name) => rm(name, { recursive: true, force: true }))
  )
})
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-evidence-'))
  temporary.push(root)
  const source = path.join(root, 'source'),
    output = path.join(root, 'output')
  const archive = path.join(source, 'evidence', 'run')
  await mkdir(archive, { recursive: true })
  return { source, output, archive }
}
const stamp = (bytes: Uint8Array) => ({
  bytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex')
})

it('publishes arbitrary evidence extensions byte-for-byte and verifies their manifest', async () => {
  const { source, output, archive } = await fixture()
  const bytes = Uint8Array.from([0, 255, 13, 10, 32, 9])
  const names = ['cpu.cpuprofile', 'run.stderr', 'build.log', 'source.mjs']
  for (const name of names) await writeFile(path.join(archive, name), bytes)
  await writeFile(
    path.join(source, 'private.mjs'),
    'outside the public evidence subtree'
  )
  await writeFile(
    path.join(archive, 'manifest.json'),
    JSON.stringify({
      files: Object.fromEntries(names.map((name) => [name, stamp(bytes)]))
    })
  )
  await copyEvidenceArchives(source, output)
  expect(await verifyEvidenceArchives(output)).toBe(4)
  for (const name of names)
    expect(await readFile(path.join(output, 'evidence', 'run', name))).toEqual(
      Buffer.from(bytes)
    )
  await expect(readFile(path.join(output, 'private.mjs'))).rejects.toThrow()
})

it.each(['missing', 'bytes', 'hash'])(
  'rejects a %s published manifest entry',
  async (failure) => {
    const { source, output, archive } = await fixture()
    const bytes = Buffer.from('original')
    await writeFile(path.join(archive, 'raw.log'), bytes)
    const expected = stamp(bytes)
    if (failure === 'bytes') expected.bytes++
    if (failure === 'hash') expected.sha256 = '0'.repeat(64)
    if (failure === 'missing') await rm(path.join(archive, 'raw.log'))
    await writeFile(
      path.join(archive, 'manifest.json'),
      JSON.stringify({ files: { 'raw.log': expected } })
    )
    await copyEvidenceArchives(source, output)
    await expect(verifyEvidenceArchives(output)).rejects.toThrow()
  }
)

it('rejects manifest traversal and symbolic-link publication', async () => {
  const { source, output, archive } = await fixture()
  await writeFile(
    path.join(archive, 'manifest.json'),
    JSON.stringify({ files: { '../escape.log': stamp(Buffer.from('x')) } })
  )
  await copyEvidenceArchives(source, output)
  await expect(verifyEvidenceArchives(output)).rejects.toThrow(
    'Invalid evidence manifest entry'
  )
  await symlink(
    path.join(archive, 'manifest.json'),
    path.join(archive, 'linked.log')
  )
  await expect(copyEvidenceArchives(source, output)).rejects.toThrow(
    'symbolic links'
  )
})

it(
  'publishes and verifies every real archived quality observation',
  { timeout: 15_000 },
  async () => {
    const { output } = await fixture()
    const source = new URL('../docs/', import.meta.url).pathname
    await copyEvidenceArchives(source, output)
    expect(await verifyEvidenceArchives(output, source)).toBeGreaterThanOrEqual(
      71
    )
    const relative =
      'evidence/integrated-quality-2026-11-17/graphora-quality-cff5b3f-diagnostic.cpuprofile'
    expect(await readFile(path.join(output, relative))).toEqual(
      await readFile(path.join(source, relative))
    )
  }
)

it('fails when the published manifest disappears or changes', async () => {
  const { source, output, archive } = await fixture()
  await writeFile(path.join(archive, 'manifest.json'), '{"files":{}}')
  await copyEvidenceArchives(source, output)
  const published = path.join(output, 'evidence', 'run', 'manifest.json')
  await writeFile(published, '{"files":{},"changed":true}')
  await expect(verifyEvidenceArchives(output, source)).rejects.toThrow(
    'manifest changed'
  )
  await rm(published)
  await expect(verifyEvidenceArchives(output, source)).rejects.toThrow()
})
