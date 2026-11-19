import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, posix, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const revision = 'fb0c3ec2a9322359e64ec258e88156275223ff41'
export const repository = 'https://github.com/kwitosse/graph-tool-research'
export const curatedPaths = [
  'concepts/README.md',
  'concepts/accessibility-and-input.md',
  'concepts/composable-views.md',
  'concepts/graph-data.md',
  'concepts/graph-investigations.md',
  'concepts/machine-readable-docs.md',
  'concepts/reusable-exploration.md',
  'concepts/saved-views.md',
  'concepts/style-scales.md',
  'getting-started/index.md',
  'getting-started/react.md',
  'getting-started/vanilla.md',
  'guides/dependency-explorer.md',
  'guides/geographic-infrastructure.md'
].map((path) => `graph-library/docs/${path}`)

export const policy = {
  admitted:
    'Simple literal inline Markdown links on prose lines; one directed edge per occurrence.',
  identity:
    'Repository-relative document paths; source path + physical line + match index for links.',
  resolution:
    'Relative .md/.html paths within the curated set; same-file fragments retained; fragment existence unchecked.',
  excluded:
    'Fenced/indented code, inline code, images, HTML lines, reference-style links, nested/escaped labels, titles, external/root-relative/query-bearing/encoded/out-of-curation destinations.',
  meaning:
    'Authored reference only; no prerequisites, recommendation, usage, completeness, reverse or transitive inference.'
}

export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex')

/** A deliberately limited extractor, not a CommonMark parser. */
export function extractReferences(sourcePath, markdown, admittedPaths) {
  const links = []
  const exclusions = { external: 0, unsupported: 0, outsideCurated: 0 }
  let fence = null
  let comment = false
  const lines = markdown.split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (
        new RegExp(`^ {0,3}${fence.marker}{${fence.length},}\\s*$`).test(line)
      )
        fence = null
      continue
    }
    if (comment || line.includes('<!--')) {
      comment = !line.includes('-->')
      continue
    }
    const opening = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (opening) {
      fence = { marker: opening[1][0], length: opening[1].length }
      continue
    }
    if (/^(?: {4}|\t|\s*<)/.test(line)) continue
    // Remove complete same-line inline-code spans, keeping surrounding prose.
    const prose = line.replace(/(`+)(.*?)\1/g, '')
    // Unpaired inline code is conservatively excluded for this whole line.
    if (prose.includes('`')) continue
    const pattern = /(?<![!\\])\[([^\x5b\x5d\\]+)\]\(([^\s()]+)\)/g
    let ordinal = 0
    for (const match of prose.matchAll(pattern)) {
      ordinal++
      const [, label, destination] = match
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(destination)) {
        exclusions.external++
        continue
      }
      if (destination.startsWith('/') || /[?%\\]/.test(destination)) {
        exclusions.unsupported++
        continue
      }
      const separator = destination.indexOf('#')
      const path = separator < 0 ? destination : destination.slice(0, separator)
      const fragment = separator < 0 ? null : destination.slice(separator + 1)
      if (path && !/\.(?:md|html)$/.test(path)) {
        exclusions.unsupported++
        continue
      }
      const target = path
        ? posix.normalize(
            posix.join(
              posix.dirname(sourcePath),
              path.replace(/\.html$/, '.md')
            )
          )
        : sourcePath
      if (!admittedPaths.has(target)) {
        exclusions.outsideCurated++
        continue
      }
      links.push({
        id: `${sourcePath}:${index + 1}:${ordinal}`,
        source: sourcePath,
        target,
        label,
        destination,
        fragment,
        line: index + 1,
        ordinal
      })
    }
  }
  return { links, exclusions }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
export function readSource(path) {
  return execFileSync('git', ['show', `${revision}:${path}`], { cwd: root })
}

export function generateDataset() {
  try {
    execFileSync('git', ['cat-file', '-e', `${revision}^{commit}`], {
      cwd: root,
      stdio: 'ignore'
    })
  } catch (cause) {
    throw new Error(
      `The documentation reference dataset needs Git commit ${revision}. ` +
        `For a shallow clone, run: git fetch --depth=1 origin ${revision}`,
      { cause }
    )
  }
  const admitted = new Set(curatedPaths)
  const documents = curatedPaths.map((path) => {
    const bytes = readSource(path)
    const text = bytes.toString('utf8')
    const title = /^# (.+)$/m.exec(text)?.[1]
    if (!title) throw Error(`Curated document has no H1: ${path}`)
    return {
      id: path,
      title,
      category: path.split('/')[2],
      bytes: bytes.length,
      sha256: sha256(bytes),
      ...extractReferences(path, text, admitted)
    }
  })
  const licensePath = 'graph-library/LICENSE'
  const licenseBytes = readSource(licensePath)
  return {
    provenance: {
      repository,
      revision,
      visibility:
        'Private source repository; source links require authorization.',
      license: 'MIT',
      licensePath,
      licenseSha256: sha256(licenseBytes),
      licenseText: licenseBytes.toString('utf8'),
      policy
    },
    documents: documents.map((document) => ({
      id: document.id,
      title: document.title,
      category: document.category,
      bytes: document.bytes,
      sha256: document.sha256,
      exclusions: document.exclusions
    })),
    references: documents.flatMap((document) => document.links)
  }
}

export const datasetPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/dataset.json'
)
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const output = `${JSON.stringify(generateDataset(), null, 2)}\n`
  if (process.argv.includes('--check')) {
    if (readFileSync(datasetPath, 'utf8') !== output)
      throw Error(
        'Documentation reference dataset differs from immutable Git sources.'
      )
    process.stdout.write(
      'Documentation reference dataset matches immutable Git sources.\n'
    )
  } else writeFileSync(datasetPath, output)
}
