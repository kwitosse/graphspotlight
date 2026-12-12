import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { URL } from 'node:url'
import {
  addProfilePolicy,
  assertBundleInputs,
  demo,
  inspectProfile,
  readProfile
} from './private-site-profile.mjs'

const root = new URL('../', import.meta.url)
const source = await readFile(new URL(`${demo}/index.html`, root), 'utf8')
const license = await readFile(new URL('LICENSE', root))
const js = 'assets/index-demo.js'
const css = 'assets/index-demo.css'
const html = addProfilePolicy(source)
  .replace(
    '  </head>',
    `    <script type="module" crossorigin src="./${js}"></script>\n    <link rel="stylesheet" crossorigin href="./${css}">\n  </head>`
  )
  .replace('    <script type="module" src="./src/main.ts"></script>\n', '')
const fixture = () =>
  new Map([
    ['index.html', Buffer.from(html)],
    ['LICENSE.txt', license],
    [js, Buffer.from('document.documentElement.lang="en";')],
    [css, Buffer.from('body{margin:0}')]
  ])
const check = (files) => inspectProfile(files, { source, license })

test('accepts only the reviewed entry and emits a stable sorted inventory', () => {
  const files = fixture()
  const result = check(files)
  assert.deepEqual(
    result.map(({ path }) => path),
    ['LICENSE.txt', css, js, 'index.html']
  )
  assert.deepEqual(check(new Map([...files].reverse())), result)
  assert.ok(result.every(({ sha256 }) => /^[a-f0-9]{64}$/.test(sha256)))
  assert.notDeepEqual(
    check(files.set(css, Buffer.from('body{margin:1px}'))),
    result
  )
})

test('rejects an altered entry, external links, wrong asset references and changed license', () => {
  assert.throws(
    () => inspectProfile(fixture(), { source: source + '\n', license }),
    /HTML changed/
  )
  for (const addition of [
    '<a href="/source/">Source</a>',
    '<a href="https://example.invalid/">External</a>',
    '<button>More examples</button>',
    '<img src="/missing.png">'
  ]) {
    assert.throws(
      () =>
        check(
          fixture().set(
            'index.html',
            Buffer.from(html.replace('</body>', addition + '</body>'))
          )
        ),
      /Unexpected HTML/
    )
  }
  assert.throws(
    () =>
      check(
        fixture().set('index.html', Buffer.from(html.replace(js, 'broken.js')))
      ),
    /Unexpected HTML/
  )
  assert.throws(
    () => check(fixture().set('LICENSE.txt', Buffer.from('MIT'))),
    /license must be copied/
  )
})

test('rejects source maps, private markers, URL literals and CSS resource imports', () => {
  for (const extra of [
    '.env',
    'storybook/index.html',
    'source.tar',
    'docs/guide.md',
    'assets/index-demo.js.map',
    'assets/index-surprise.js'
  ])
    assert.throws(
      () => check(fixture().set(extra, Buffer.alloc(0))),
      /file inventory/
    )
  for (const code of [
    '//# sourceMappingURL=index.js.map',
    `fetch("https://example.invalid")`,
    `fetch("\\x68ttps://example.invalid")`,
    `console.log("sample-owner/graphspotlight")`,
    `location.href="/source/viewer.html"`,
    `fetch("//example.invalid")`
  ])
    assert.throws(
      () => check(fixture().set(js, Buffer.from(code))),
      /private marker|Unapproved URL/
    )
  assert.throws(
    () =>
      check(
        fixture().set(css, Buffer.from('body{background:url(/docs/x.png)}'))
      ),
    /Unapproved URL or import/
  )
})

test('rejects an unexpected directory and a symlink with an approved filename', async () => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), 'private-profile-test-')
  )
  try {
    await mkdir(path.join(directory, '.git'))
    await assert.rejects(
      readProfile(directory),
      /extra file, directory or symlink/
    )
    await rm(path.join(directory, '.git'), { recursive: true })
    await symlink(
      path.join(directory, 'missing'),
      path.join(directory, 'index.html')
    )
    await assert.rejects(
      readProfile(directory),
      /extra file, directory or symlink/
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects unexpected rendered dependencies and stylesheet inputs', () => {
  const plugin = assertBundleInputs('/fixture')
  const entry = {
    type: 'chunk',
    isEntry: true,
    facadeModuleId: `/fixture/${demo}/index.html`,
    imports: [],
    dynamicImports: [],
    referencedFiles: [],
    modules: {
      [`/fixture/${demo}/src/main.ts`]: { renderedLength: 100 },
      '/fixture/node_modules/third-party/a.js': { renderedLength: 0 }
    }
  }
  const checkBundle = (chunk, dependencies = []) =>
    plugin.generateBundle.call(
      { getModuleIds: () => dependencies },
      {},
      { 'index.js': chunk }
    )
  assert.doesNotThrow(() => checkBundle(entry))
  assert.throws(
    () => checkBundle({ ...entry, dynamicImports: ['other.js'] }),
    /script entry/
  )
  assert.throws(
    () =>
      checkBundle({
        ...entry,
        modules: {
          '/fixture/node_modules/third-party/a.js': { renderedLength: 10 }
        }
      }),
    /JavaScript input/
  )
  assert.throws(
    () => checkBundle(entry, ['/fixture/node_modules/third-party/extra.css']),
    /stylesheet input/
  )
})
