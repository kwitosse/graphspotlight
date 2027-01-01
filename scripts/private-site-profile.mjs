import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { TextDecoder } from 'node:util'
import ts from 'typescript'

export const demo = 'examples/vanilla/quick-start'
const htmlDigest =
  'e804d9977229615d216d2282d11a4acd39ed280c9e3ab9693c8cacf1e01740f5'
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

const jsPath = /^assets\/index-[A-Za-z0-9_-]+\.js$/
const cssPath = /^assets\/index-[A-Za-z0-9_-]+\.css$/
const approvedPackageModule =
  /^packages\/(?:analytics|core|engine|interactions|layouts|renderer)\/dist\/[a-z0-9/-]+\.js$/
const demoModules = new Set([
  `${demo}/index.html`,
  `${demo}/src/main.ts`,
  `${demo}/src/style.css`,
  `${demo}/src/mount-graph.ts`,
  'examples/shared/quick-start.ts'
])
const standardNamespaces = new Set([
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/2000/svg'
])
const forbiddenText =
  /graph-tool-research|(?:^|[^\w.@/-])[\w.-]+\/graphspotlight(?=$|[^\w.-])|(?:github\.com|gitlab\.com)\/|BEGIN [A-Z ]*PRIVATE KEY|[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|source(?:Mapping)?URL\s*=|\/(?:workspace\/|home\/|users\/)|[a-z]:\\users\\|(?:localhost|127\.0\.0\.1):\d/i
const imageProtocolMarker =
  /^data:image\/(?:png(?:;base64,|;)?|jpeg;?|webp;?|gif;|svg\+xml;charset=utf-8,)?$/
const externalLiteral =
  /^(?:\s*(?:(?:https?|ftp|wss?|mailto|tel|data|blob|file|javascript):|\/\/)|\s*\/[^/])/i
const externalMarkup =
  /(?:https?|data|file):|\\|\/\*#|@import\b|\b(?:url|src|image-set)\s*\(/i

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function verifyDemoHtml(source) {
  if (digest(source) !== htmlDigest)
    throw new Error('The standalone demo HTML changed. Re-review the entry.')
}

export function addProfilePolicy(source) {
  return source.replace(
    '<meta charset="UTF-8" />',
    `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
  )
}

export function assertBundleInputs(root) {
  return {
    name: 'private-site-profile-inputs',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'asset') continue
        if (
          !output.isEntry ||
          output.facadeModuleId !== path.join(root, demo, 'index.html') ||
          output.imports.length ||
          output.dynamicImports.length ||
          output.referencedFiles.length
        ) {
          throw new Error('Unexpected private site script entry or dependency.')
        }
        for (const [id, { renderedLength }] of Object.entries(output.modules)) {
          if (!renderedLength) continue
          const relative = path.relative(root, id).split(path.sep).join('/')
          if (
            !demoModules.has(relative) &&
            !approvedPackageModule.test(relative)
          )
            throw new Error(
              'Unexpected JavaScript input in private site bundle.'
            )
        }
      }
      for (const id of this.getModuleIds()) {
        const relative = path.relative(root, id).split(path.sep).join('/')
        if (
          /\.[cm]?(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:\?|$)/i.test(
            relative
          ) &&
          !demoModules.has(relative)
        ) {
          throw new Error('Unexpected stylesheet input in private site bundle.')
        }
      }
    }
  }
}

function assertScript(text) {
  const parsed = ts.createSourceFile(
    'index.js',
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS
  )
  if (parsed.parseDiagnostics.length)
    throw new Error('Invalid site JavaScript.')
  function visit(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const text = node.text.replace(
        /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/,
        '<svg'
      )
      if (
        !standardNamespaces.has(text) &&
        !imageProtocolMarker.test(text) &&
        (forbiddenText.test(text) ||
          externalLiteral.test(text) ||
          /(?:https?|ftp):\/\//i.test(text))
      ) {
        throw new Error('Unapproved URL or private marker in site JavaScript.')
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
}

function matchesEntry(html, source, js, css) {
  const expected = addProfilePolicy(source)
    .replace(
      '  </head>',
      `    <script type="module" crossorigin src="./${js}"></script>\n    <link rel="stylesheet" crossorigin href="./${css}">\n  </head>`
    )
    .replace('    <script type="module" src="./src/main.ts"></script>\n', '')
  return html === expected
}

export function inspectProfile(files, { source, license }) {
  verifyDemoHtml(source)
  const names = [...files.keys()].sort()
  const js = names.find((name) => jsPath.test(name))
  const css = names.find((name) => cssPath.test(name))
  if (
    !js ||
    !css ||
    names.join('\n') !==
      ['LICENSE.txt', css, js, 'index.html'].sort().join('\n')
  )
    throw new Error('Unexpected private site file inventory.')
  if (!files.get('LICENSE.txt').equals(license))
    throw new Error('The project license must be copied unchanged.')

  const decoder = new TextDecoder('utf-8', { fatal: true })
  const html = decoder.decode(files.get('index.html'))
  const stylesheet = decoder.decode(files.get(css))
  const script = decoder.decode(files.get(js))
  if (!matchesEntry(html, source, js, css))
    throw new Error('Unexpected HTML or unapproved link in private site entry.')
  for (const content of [html, stylesheet, script]) {
    if (forbiddenText.test(content))
      throw new Error(
        'Unapproved private marker or source map in private site.'
      )
  }
  if (externalMarkup.test(stylesheet))
    throw new Error('Unapproved URL or import in private site stylesheet.')
  assertScript(script)
  return names.map((name) => ({
    path: name,
    bytes: files.get(name).length,
    sha256: digest(files.get(name))
  }))
}

export async function readProfile(directory) {
  if (!(await lstat(directory)).isDirectory())
    throw new Error('Expected a regular private site directory.')
  const files = new Map()
  async function walk(prefix) {
    for (const entry of await readdir(path.join(directory, prefix), {
      withFileTypes: true
    })) {
      const relative = path.posix.join(prefix, entry.name)
      if (entry.isDirectory() && relative === 'assets') {
        await walk(relative)
      } else if (
        entry.isFile() &&
        (relative === 'index.html' ||
          relative === 'LICENSE.txt' ||
          jsPath.test(relative) ||
          cssPath.test(relative))
      ) {
        files.set(relative, await readFile(path.join(directory, relative)))
      } else {
        throw new Error(
          'Rejected extra file, directory or symlink in private site.'
        )
      }
    }
  }
  await walk('')
  return files
}
