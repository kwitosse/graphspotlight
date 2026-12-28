import { readFile, readdir, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { URL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { createHighlighter } from 'shiki'
import { transformerStyleToClass } from '@shikijs/transformers'
import { siteIcons } from './site-icons.mjs'
import { readerHead, readerNavigation } from './api-appearance.mjs'

// Every published `/source/<path>` stays a byte-identical raw file (copy,
// fetch, curl). Next to it, `/source/<path>.html` is a readable viewer page
// with highlighting, line numbers and a way back to the live example.
export const sourceViewerSuffix = '.html'
export const sourceViewerStylesheet = 'source-viewer.css'
export const sourceViewerScript = 'source-viewer.js'

export function sourceViewerHref(rawHref) {
  return rawHref + sourceViewerSuffix
}

const languages = new Map([
  ['.ts', 'ts'],
  ['.tsx', 'tsx'],
  ['.mjs', 'js'],
  ['.js', 'js'],
  ['.css', 'css'],
  ['.json', 'json'],
  ['.md', 'md'],
  ['.html.txt', 'html']
])

export function sourceLanguage(file) {
  for (const [extension, language] of languages) {
    if (file.endsWith(extension)) return language
  }
  return 'text'
}

/** Returns a function that reads a file and highlights it. */
export async function createSourceHighlighter() {
  const highlighter = await createHighlighter({
    themes: ['github-light', 'github-dark'],
    langs: [...new Set(languages.values())]
  })
  const toClass = transformerStyleToClass({ classPrefix: 'sv-' })
  return async (file) => {
    const text = (await readFile(file, 'utf8')).replace(/\n$/, '')
    const code = highlighter.codeToHtml(text, {
      lang: sourceLanguage(file),
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
      transformers: [
        toClass,
        {
          line(node, line) {
            node.properties.id = `L${line}`
          }
        }
      ]
    })
    return { code, lineCount: text.split('\n').length, css: toClass.getCSS() }
  }
}

/** Highlighting takes most of the time, so every processor core helps. */
async function highlightAll(files, write) {
  // A class is named after its style, so all workers agree on the names.
  const rules = new Set()
  const queue = [...files]
  await Promise.all(
    Array.from(
      { length: Math.min(availableParallelism(), files.length) },
      async () => {
        const worker = new Worker(
          new URL('./source-viewer-worker.mjs', import.meta.url)
        )
        const failed = new Promise((_resolve, reject) =>
          worker.once('error', reject)
        )
        try {
          let css = ''
          for (let file = queue.shift(); file; file = queue.shift()) {
            const answer = new Promise((resolve) =>
              worker.once('message', resolve)
            )
            worker.postMessage(file)
            const result = await Promise.race([answer, failed])
            css = result.css
            await write(file, result)
          }
          for (const rule of css.match(/[^}]+\}/g) ?? []) rules.add(rule)
        } finally {
          await worker.terminate()
        }
      }
    )
  )
  return [...rules].sort().join('')
}

export async function writeSourceViewers({ siteRoot, manifest, revision }) {
  const sourceRoot = path.join(siteRoot, 'source')
  const files = (await listFiles(sourceRoot)).filter(
    (file) => !file.endsWith(sourceViewerSuffix)
  )
  const css = await highlightAll(files, async (file, { code, lineCount }) => {
    const relative = path.relative(sourceRoot, file).split(path.sep).join('/')
    await writeFile(
      file + sourceViewerSuffix,
      renderSourcePage({
        relative,
        code,
        lineCount,
        context: sourceContext(relative, manifest),
        revision
      })
    )
  })
  await writeFile(
    path.join(siteRoot, sourceViewerStylesheet),
    (await readFile(new URL('./source-viewer.css', import.meta.url), 'utf8')) +
      '\n/* Generated token colors (github-light / github-dark). */\n' +
      tokenCss(css)
  )
  await writeFile(
    path.join(siteRoot, sourceViewerScript),
    await readFile(
      new URL('./source-viewer.client.js', import.meta.url),
      'utf8'
    )
  )
  return files.length
}

// Token classes carry both theme colors; pick one per appearance.
function tokenCss(css) {
  const tokens = '.source-code [class^="sv-"], .source-code [class*=" sv-"]'
  const dark = (prefix) =>
    tokens.replaceAll('.source-code', `${prefix} .source-code`)
  return (
    css
      .replace(/--shiki-light:/g, '--sv-light:')
      .replace(/--shiki-dark:/g, '--sv-dark:')
      // Parameters in github-light are too faint on white (3.5:1).
      .replace(/--sv-light:#E36209/gi, '--sv-light:#a64200')
      // github-dark comments are too faint on the product surface (3:1).
      .replace(/--sv-dark:#6A737D/gi, '--sv-dark:#9aa5b5') +
    `\n${tokens} { color: var(--sv-light); }\n` +
    `${dark(':root[data-graphora-theme="dark"]')} { color: var(--sv-dark); }\n` +
    '@media (prefers-color-scheme: dark) {\n' +
    `  ${dark(':root:not([data-graphora-theme])')} { color: var(--sv-dark); }\n` +
    '}\n'
  )
}

export function sourceContext(relative, manifest) {
  const repositoryPath = relative.replace(/^revisions\/[a-f0-9]{40}\//, '')
  const pinned = repositoryPath !== relative
  const example =
    manifest.examples.find(({ sourcePath }) => sourcePath === repositoryPath) ??
    manifest.examples.find(({ path: examplePath }) =>
      repositoryPath.startsWith(examplePath + '/')
    )
  return {
    repositoryPath,
    pinned,
    example: example && {
      title: example.title,
      href: '/' + example.path.replace(/^examples\//, '') + '/index.html',
      guidePath: example.guidePath ?? '/docs/examples/'
    }
  }
}

function renderSourcePage({ relative, code, lineCount, context, revision }) {
  const { repositoryPath, example, pinned } = context
  const fileName = repositoryPath
    .split('/')
    .at(-1)
    .replace(/\.txt$/, '')
  const directory = repositoryPath.split('/').slice(0, -1).join('/')
  const rawHref = '/source/' + relative
  const shortRevision = /^[a-f0-9]{40}$/.test(revision)
    ? revision.slice(0, 7)
    : revision
  const back = example
    ? `<a class="source-back" href="${escapeAttribute(example.href)}">` +
      `Back to ${escapeHtml(example.title)}</a>`
    : '<a class="source-back" href="/gallery/#examples">Back to the gallery</a>'
  const guide = example
    ? `<a href="${escapeAttribute(example.guidePath)}">Guide</a>`
    : '<a href="/docs/">Docs</a>'
  return (
    '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex">' +
    `<meta name="description" content="${escapeAttribute(`Source of ${repositoryPath} in the GraphSpotlight examples.`)}">` +
    `<title>${escapeHtml(fileName)} · GraphSpotlight source</title>` +
    siteIcons +
    readerHead +
    `<link rel="stylesheet" href="/${sourceViewerStylesheet}">` +
    `<script type="module" src="/${sourceViewerScript}"></script>` +
    '</head><body>' +
    '<a class="reader-skip" href="#source">Skip to code</a>' +
    '<header class="source-site">' +
    readerNavigation() +
    '</header><div class="source-header">' +
    '<nav class="source-nav" aria-label="Source navigation">' +
    back +
    guide +
    '</nav>' +
    '<div class="source-title">' +
    `<p class="source-path">${escapeHtml(directory)}/</p>` +
    `<h1>${escapeHtml(fileName)}</h1>` +
    '<p class="source-meta">' +
    `<span>${lineCount} lines</span>` +
    `<span>${pinned ? 'Pinned to' : 'Built from'} revision <code>${escapeHtml(shortRevision)}</code></span>` +
    '</p></div>' +
    '</div>' +
    '<main class="source-main">' +
    '<div class="source-toolbar" role="group" aria-label="Source actions">' +
    '<button type="button" data-copy-source hidden><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/></svg>Copy source</button>' +
    '<button type="button" data-wrap-source aria-pressed="false" hidden>Wrap lines</button>' +
    `<a href="${escapeAttribute(rawHref)}" data-raw-source>Raw file</a>` +
    '<p class="source-status" role="status"></p>' +
    '</div>' +
    `<section id="source" class="source-code" tabindex="0" aria-label="${escapeAttribute(fileName)} source, ${lineCount} lines">` +
    code +
    '</section></main></body></html>\n'
  )
}

async function listFiles(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await listFiles(entryPath)))
    else if (entry.isFile()) files.push(entryPath)
  }
  return files.sort()
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('"', '&quot;')
}
