import { spawnSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { isDeepStrictEqual } from 'node:util'
import { inflateSync } from 'node:zlib'

const output = 'docs/api/reference'
const assets = ['hierarchy', 'navigation', 'search'].map((name) =>
  join(output, 'assets', `${name}.js`)
)
const reflectionAttribute = /data-refl="(\d+)"/g
const args = process.argv.slice(2)

async function readIfPresent(file) {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function hierarchyPages() {
  const files = (await readdir(output, { recursive: true })).filter((file) =>
    file.endsWith('.html')
  )
  const pages = await Promise.all(
    files.map(async (file) => [
      file,
      await readFile(join(output, file), 'utf8')
    ])
  )
  return new Map(pages.filter(([, html]) => html.includes('data-refl="')))
}

function unpack(source) {
  const match = /^(window\.\w+Data = ")([A-Za-z0-9+/=]+)(";?\s*)$/.exec(source)
  if (!match) return undefined
  return {
    wrapper: match[1] + match[3],
    data: inflateSync(globalThis.Buffer.from(match[2], 'base64'))
  }
}

function canonicalHierarchy(data) {
  const hierarchy = JSON.parse(data)
  const { roots, reflections } = hierarchy
  const url = (id) => reflections[id].url
  return {
    ...hierarchy,
    roots: roots.map(url),
    reflections: Object.fromEntries(
      Object.values(reflections).map((reflection) => [
        reflection.url,
        reflection.children === undefined
          ? reflection
          : { ...reflection, children: reflection.children.map(url) }
      ])
    )
  }
}

const previous = args.length ? [] : await Promise.all(assets.map(readIfPresent))
const previousPages = previous[0] === undefined ? null : await hierarchyPages()
const generated = spawnSync(
  'pnpm',
  ['exec', 'typedoc', '--options', 'typedoc.json', ...args],
  { stdio: 'inherit' }
)
if (generated.error) throw generated.error
if (generated.status !== 0) process.exit(generated.status ?? 1)

for (const [index, source] of previous.entries()) {
  if (source === undefined) continue
  const current = await readFile(assets[index], 'utf8')
  const before = unpack(source)
  const after = unpack(current)
  if (!before || !after || before.wrapper !== after.wrapper) continue

  // TypeDoc embeds compressed data. Different zlib versions can encode the
  // same payload differently, so keep the original bytes when it matches.
  if (before.data.equals(after.data)) {
    if (source !== current) await writeFile(assets[index], source)
    continue
  }

  // TypeDoc allocates reflection IDs during conversion, including for private
  // declarations. Keep the previous hierarchy and its HTML references together
  // when names, links, relationships, and page content are identical.
  if (index !== 0 || previousPages === null) continue
  if (
    !isDeepStrictEqual(
      canonicalHierarchy(before.data),
      canonicalHierarchy(after.data)
    )
  )
    continue
  const pages = await hierarchyPages()
  if (
    pages.size !== previousPages.size ||
    [...pages].some(([file, html]) => {
      const old = previousPages.get(file)
      return (
        old?.replaceAll(reflectionAttribute, '') !==
        html.replaceAll(reflectionAttribute, '')
      )
    })
  )
    continue

  await Promise.all([
    writeFile(assets[index], source),
    ...[...previousPages].map(([file, html]) =>
      writeFile(join(output, file), html)
    )
  ])
}
