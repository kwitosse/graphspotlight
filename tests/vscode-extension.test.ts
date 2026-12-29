import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'esbuild'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createGit, listFiles, readChanges } from '../apps/vscode/src/git'
import { createReader, folderFor } from '../apps/vscode/src/project'
import { ProjectReader } from '../apps/vscode/src/reader'
import { drawnMap, reachOf, sameOr } from '../apps/vscode/src/view/model'
import { findImports } from '../examples/react/repo-map/src/imports'
import {
  cyclesOf,
  impactOf,
  linksOf,
  neverImported,
  wayAround
} from '../examples/react/repo-map/src/insights'

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'project-graph-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function write(files: Record<string, string>) {
  for (const [at, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, at)), { recursive: true })
    writeFileSync(path.join(root, at), text)
  }
}
const run = (...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args],
    { cwd: root, stdio: 'pipe' }
  )
const git = () => createGit('git', root)
const all = { listed: null, folder: null, maxFiles: 1000 }

const small = {
  'src/a.ts': 'export const a = 1\n',
  'src/b.ts': 'export const b = 2\n',
  'src/index.ts': "export * from './a'\nexport { b } from './b'\n",
  'src/uses-a.ts': "import { a } from './index'\n",
  'src/uses-b.ts': "import { b as other } from '.'\n",
  'src/a.test.ts': "import { a } from './index'\n",
  'src/a.stories.ts': "import { a } from './index'\n"
}

describe('project graph: reading a folder', () => {
  it('draws code, keeps tests aside and skips links', async () => {
    write({ ...small, 'node_modules/x/index.js': '', 'README.md': '' })
    symlinkSync(path.join(root, 'src/a.ts'), path.join(root, 'src/link.ts'))
    const read = (await createReader(root)(all))!
    expect(read.tests).toEqual(['src/a.stories.ts', 'src/a.test.ts'])
    expect(drawnMap(read, new Map()).files.map(({ path: at }) => at)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/index.ts',
      'src/uses-a.ts',
      'src/uses-b.ts'
    ])
    expect(read.map).toMatchObject({ tests: 2, missing: 0 })
  })

  it('sees edits, new files and deleted files', async () => {
    write(small)
    const read = createReader(root)
    await read(all)
    write({ 'src/uses-a.ts': '// nothing any more\n', 'src/c.ts': '' })
    rmSync(path.join(root, 'src/uses-b.ts'))
    const { map } = (await read(all))!
    const paths = map.files.map(({ path: at }) => at)
    expect(paths).toContain('src/c.ts')
    expect(paths).not.toContain('src/uses-b.ts')
    expect(map.imports.some(({ source }) => source === 'src/uses-a.ts')).toBe(
      false
    )
  })

  it('starts with a part that fits and finds the part of a file', async () => {
    write(
      Object.fromEntries(
        ['one', 'two'].flatMap((folder, index) =>
          Array.from({ length: 6 + index }, (_, at) => [
            `${folder}/${at}.ts`,
            ''
          ])
        )
      )
    )
    const { map } = (await createReader(root)({ ...all, maxFiles: 8 }))!
    expect(map.folder).toBe('two')
    // The panel only offers a smaller part when this many files are shown.
    expect(map.limit).toBe(8)
    expect(folderFor(map, 'one/3.ts', 8)).toBe('one')
  })

  it('answers nothing for a folder without code', async () => {
    write({ 'README.md': 'Hello' })
    expect(await createReader(root)(all)).toBeNull()
  })
})

describe('project graph: changes from Git', () => {
  it('compares with the last commit or with the main branch', async () => {
    write({ ...small, '.gitignore': 'secret.ts\n', 'secret.ts': '' })
    run('init', '-q', '-b', 'main')
    run('add', '-A')
    run('commit', '-qm', 'first')
    run('checkout', '-qb', 'feature')
    write({ 'src/b.ts': 'export const b = 3\n' })
    run('commit', '-qam', 'second')
    write({ 'src/a.ts': 'export const a = 2\n', 'src/näu file.ts': '' })
    rmSync(path.join(root, 'src/uses-b.ts'))

    expect(await readChanges(git(), 'working')).toEqual({
      scope: 'working',
      base: 'main',
      files: ['src/a.ts', 'src/näu file.ts'],
      deleted: ['src/uses-b.ts']
    })
    expect((await readChanges(git(), 'branch'))?.files).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/näu file.ts'
    ])
    const listed = await listFiles(git())
    expect(listed).toContain('src/näu file.ts')
    expect(listed).not.toContain('secret.ts')
    // A folder inside the repository gets paths of its own.
    expect(
      (await readChanges(createGit('git', path.join(root, 'src')), 'working'))
        ?.files
    ).toEqual(['a.ts', 'näu file.ts'])
  })

  it('works before the first commit and without a repository', async () => {
    write(small)
    expect(await readChanges(git(), 'working')).toBeNull()
    expect(await listFiles(git())).toBeNull()
    run('init', '-q')
    run('add', 'src/a.ts')
    const changes = await readChanges(git(), 'branch')
    expect(changes).toMatchObject({ scope: 'working', base: null })
    expect(changes?.files).toHaveLength(Object.keys(small).length)
  })

  it('does not start a program that the repository names', async () => {
    write({
      ...small,
      'hook.sh': `#!/bin/sh\ntouch "${root}/started"\n`
    })
    run('init', '-q')
    run('add', '-A')
    run('commit', '-qm', 'first')
    execFileSync('chmod', ['+x', path.join(root, 'hook.sh')])
    run('config', 'core.fsmonitor', path.join(root, 'hook.sh'))
    run('update-index', '--fsmonitor')
    rmSync(path.join(root, 'started'), { force: true })
    await readChanges(git(), 'working')
    await listFiles(git())
    expect(existsSync(path.join(root, 'started'))).toBe(false)
  })
})

describe('project graph: through index files', () => {
  const imports = (files: Record<string, string>) =>
    findImports(new Map(Object.entries(files)), new Map(), {
      throughIndex: true
    })
  const text = (files: Record<string, string>) =>
    imports(files)
      .map(
        ({ source, target, via }) =>
          `${source} > ${target}${via ? ` via ${via.join()}` : ''}`
      )
      .sort()

  it('links to the file that a name comes from', () => {
    expect(text(small)).toEqual([
      'src/a.stories.ts > src/a.ts via src/index.ts',
      'src/a.test.ts > src/a.ts via src/index.ts',
      'src/index.ts > src/a.ts',
      'src/index.ts > src/b.ts',
      'src/uses-a.ts > src/a.ts via src/index.ts',
      'src/uses-b.ts > src/b.ts via src/index.ts'
    ])
  })

  it('follows new names, defaults and several index files', () => {
    expect(
      text({
        'deep.ts': 'export default class Deep {}\n',
        'inner/index.ts': "export { default as Deep } from '../deep'\n",
        'outer.ts': "export { Deep as Renamed } from './inner'\n",
        'use.ts': "import { type Renamed } from './outer'\n"
      })
    ).toContain('use.ts > deep.ts via outer.ts')
  })

  it('stays with the index when the origin is unclear', () => {
    const files = {
      'a.ts': 'export const a = 1\n',
      'index.ts': "export * from './a'\nexport const own = 1\n",
      'space.ts': "import * as everything from './index'\n",
      'own.ts': "import { own } from './index'\n",
      'unknown.ts': "import { missing } from './index'\n",
      'loop.ts': "export * from './loop2'\n",
      'loop2.ts': "export * from './loop'\n",
      'lost.ts': "import { nowhere } from './loop'\n"
    }
    expect(text(files)).toEqual(
      expect.arrayContaining([
        'space.ts > index.ts',
        'own.ts > index.ts',
        'unknown.ts > index.ts',
        'lost.ts > loop.ts'
      ])
    )
  })

  it('reads what a Python package passes on', () => {
    expect(
      text({
        'shop/__init__.py':
          'from .cart import Cart as Basket\nfrom .money import *\nfrom . import tools\n',
        'shop/cart.py': 'class Cart:\n    pass\n',
        'shop/money.py': 'CURRENCY: str = "EUR"\n',
        'shop/tools.py': '',
        'app.py': 'from shop import Basket, CURRENCY, tools, VERSION\n'
      })
    ).toEqual([
      'app.py > shop/__init__.py',
      'app.py > shop/cart.py via shop/__init__.py',
      'app.py > shop/money.py via shop/__init__.py',
      'app.py > shop/tools.py',
      'shop/__init__.py > shop/cart.py',
      'shop/__init__.py > shop/money.py',
      'shop/__init__.py > shop/tools.py'
    ])
  })

  it('counts a change to the index itself for everybody', async () => {
    write(small)
    const read = (await createReader(root)(all))!
    const links = linksOf(read.map)
    expect([...impactOf(links, 'src/a.ts').keys()]).not.toContain(
      'src/uses-b.ts'
    )
    expect([...impactOf(links, 'src/index.ts').keys()]).toEqual(
      expect.arrayContaining(['src/uses-a.ts', 'src/uses-b.ts'])
    )
    expect(neverImported(read.map, links)).not.toContain('src/index.ts')
  })

  it('still finds a circle that runs through an index', async () => {
    write({
      'index.ts': "export * from './a'\nexport * from './b'\n",
      'a.ts': "import { b } from './index'\nexport const a = b\n",
      'b.ts': 'export const b = 1\n'
    })
    const { map } = (await createReader(root)(all))!
    expect(cyclesOf(map)).toEqual([['a.ts', 'index.ts']])
    expect(wayAround(linksOf(map), ['a.ts', 'index.ts'])).toHaveLength(3)
  })
})

describe('project graph: view', () => {
  it('splits the reach of a change into files and tests to run', async () => {
    write(small)
    const read = (await createReader(root)(all))!
    const { impact, tests } = reachOf(linksOf(read.map), new Set(read.tests), [
      'src/a.ts'
    ])
    expect([...impact]).toEqual([
      ['src/a.ts', 0],
      ['src/index.ts', 1],
      ['src/uses-a.ts', 1]
    ])
    // Stories import it as well, but no test runner starts them.
    expect(tests).toEqual(['src/a.test.ts'])
  })

  it('keeps the size of a circle after an edit', async () => {
    write(small)
    const read = createReader(root)
    const sizes = new Map<string, number>()
    const project = async () => ({ ...(await read(all))!, changes: null })
    drawnMap(await project(), sizes)
    write({ 'src/a.ts': 'export const a = 1\n'.repeat(50) })
    const file = drawnMap(await project(), sizes).files[0]
    expect(file).toMatchObject({ path: 'src/a.ts', lines: 50, sizedBy: 1 })
  })

  it('keeps an equal value', () => {
    const old = { impact: new Map([['a', 0]]) }
    expect(sameOr(old, { impact: new Map([['a', 0]]) })).toBe(old)
    expect(sameOr(old, { impact: new Map([['a', 1]]) })).not.toBe(old)
  })
})

describe('project graph: the worker', () => {
  it('gives up on a file that keeps it busy, and then reads again', async () => {
    write({
      'project/a.ts': "import './b'\n",
      // Without a limit, this takes many minutes.
      'project/b.ts': `import${' '.repeat(390_000)}x`
    })
    const file = path.join(root, 'worker.js')
    await build({
      entryPoints: ['apps/vscode/src/worker.ts'],
      outfile: file,
      bundle: true,
      platform: 'node',
      format: 'cjs'
    })
    const reader = new ProjectReader(file, path.join(root, 'project'), 300)
    const read = () => reader.read(all, () => {})
    try {
      // The second request waits behind the first one.
      const answers = await Promise.allSettled([read(), read()])
      for (const answer of answers)
        expect(String((answer as PromiseRejectedResult).reason)).toContain(
          'takes too long'
        )
      write({ 'project/b.ts': '' })
      expect((await read())!.map.imports).toHaveLength(1)
    } finally {
      reader.close()
    }
  })
})
