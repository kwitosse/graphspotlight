import { describe, expect, it, vi } from 'vitest'
import {
  chooseFiles,
  MAX_FILES,
  type Entry
} from '../examples/react/repo-map/src/choose-files'
import { createGitHub } from '../examples/react/repo-map/src/github'
import { groupFiles } from '../examples/react/repo-map/src/groups'
import { findImports } from '../examples/react/repo-map/src/imports'
import {
  cyclesOf,
  impactOf,
  linksOf,
  neverImported,
  wayAround,
  widestReach
} from '../examples/react/repo-map/src/insights'
import {
  badgeFor,
  readPlace,
  readRequest,
  writePlace
} from '../examples/react/repo-map/src/link'
import { createMap } from '../examples/react/repo-map/src/map'
import { createRoutes, packFiles } from '../examples/react/repo-map/src/pack'
import { sampleMap } from '../examples/react/repo-map/src/sample'

const entries = (...paths: string[]): Entry[] =>
  paths.map((path) => ({ path, size: 10 }))

/** Imports as `source > target`, with `(type)` for types. */
function read(files: Record<string, string>, settings = {}) {
  return findImports(
    new Map(Object.entries(files)),
    new Map(Object.entries(settings))
  )
    .map(
      ({ source, target, typeOnly }) =>
        `${source} > ${target}${typeOnly ? ' (type)' : ''}`
    )
    .sort()
}
function mapOf(files: Record<string, string>) {
  const texts = new Map(Object.entries(files))
  return createMap(
    { name: 'a/b', commit: 'c', cut: false },
    chooseFiles(entries(...texts.keys()), null),
    texts
  )
}

describe('repo map: imports', () => {
  it('reads every kind of JavaScript import', () => {
    expect(
      read({
        'src/a.ts': `
          import b, { type X } from './b.js'
          import type { C } from './c'
          export * from "./d"
          import './e.css'
          const f = await import('./f')
          const g = require('./g')
          // import h from './h'
          /* import h from './h' */
          const address = 'https://x.dev' // ./h
          import {
            many,
            lines
          } from './folder'
          export const from = 1
          import self from './a'
          import react from 'react'`,
        'src/b.ts': '',
        'src/c.d.ts': '',
        'src/c.ts': '',
        'src/d.mjs': '',
        'src/f.vue': '',
        'src/g.cjs': '',
        'src/h.ts': '',
        'src/folder/index.tsx': ''
      })
    ).toEqual([
      'src/a.ts > src/b.ts',
      'src/a.ts > src/c.ts (type)',
      'src/a.ts > src/d.mjs',
      'src/a.ts > src/f.vue',
      'src/a.ts > src/folder/index.tsx',
      'src/a.ts > src/g.cjs'
    ])
  })

  it('counts an import that is needed for more than types', () => {
    expect(
      read({
        'a.ts': "import type { B } from './b'\nimport { b } from './b'",
        'b.ts': ''
      })
    ).toEqual(['a.ts > b.ts'])
  })

  it('follows workspace packages, aliases and internal names', () => {
    expect(
      read(
        {
          'app/src/main.ts': `
            import '@/x'
            import '~lib/y'
            import '@acme/ui'
            import '@acme/ui/button'
            import '#own/z'
            import '#same/w'`,
          'app/src/x.ts': '',
          'app/lib/y.ts': '',
          'app/own/z.ts': '',
          'app/own/w/w.ts': '',
          'ui/src/index.ts': '',
          'ui/src/button.tsx': ''
        },
        {
          'app/tsconfig.json':
            '{ // comment\n "compilerOptions": { "paths": { "~lib/*": ["./lib/*"], }, } }',
          'app/package.json':
            '{"imports":{"#own/*":{"default":"./own/*.ts"},"#same/*":"./own/*/*.ts"}}',
          'ui/package.json': '{"name":"@acme/ui","main":"dist/index.js"}',
          'broken/package.json': '{'
        }
      )
    ).toEqual([
      'app/src/main.ts > app/lib/y.ts',
      'app/src/main.ts > app/own/w/w.ts',
      'app/src/main.ts > app/own/z.ts',
      'app/src/main.ts > app/src/x.ts',
      'app/src/main.ts > ui/src/button.tsx',
      'app/src/main.ts > ui/src/index.ts'
    ])
  })

  it('reads Python, with relative imports and type checking', () => {
    expect(
      read({
        'src/app/__init__.py': 'from .core import (\n  run,\n  stop\n)',
        'src/app/core.py': `
import os, app.tools
from . import views
"""
from .hidden import x
"""
if TYPE_CHECKING:
    from .types import A

from .deep.leaf import thing`,
        'src/app/tools.py': 'from ..outside import x',
        'src/app/views.py': '',
        'src/app/types.py': '',
        'src/app/hidden.py': '',
        'src/app/deep/leaf.py': 'from ..core import run'
      })
    ).toEqual([
      'src/app/__init__.py > src/app/core.py',
      'src/app/core.py > src/app/deep/leaf.py',
      'src/app/core.py > src/app/tools.py',
      'src/app/core.py > src/app/types.py (type)',
      'src/app/core.py > src/app/views.py',
      'src/app/deep/leaf.py > src/app/core.py'
    ])
  })

  it('finds the Go files that hold the names in use', () => {
    expect(
      read(
        {
          'main.go': `package main
import (
	"fmt"
	st "example.com/app/store"
)
func main() { fmt.Println(st.Open(), st.Limit) }`,
          'store/open.go': 'package store\nfunc Open() {}',
          'store/limits.go': 'package store\nconst (\n\tLimit = 1\n)',
          'store/other.go': 'package store\nfunc Other() {}'
        },
        { 'go.mod': 'module example.com/app\n' }
      )
    ).toEqual(['main.go > store/limits.go', 'main.go > store/open.go'])
  })

  it('reads Rust modules and nested use trees', () => {
    expect(
      read(
        {
          'src/lib.rs': 'pub mod net;\nmod util;',
          'src/net/mod.rs':
            'mod http;\nuse crate::{util::{self, trim}, net::http::Get};',
          'src/net/http.rs': 'use super::super::util::trim;',
          'src/util.rs': 'use std::fmt;'
        },
        { 'Cargo.toml': '[package]\nname = "my-app"' }
      )
    ).toEqual([
      'src/lib.rs > src/net/mod.rs',
      'src/lib.rs > src/util.rs',
      'src/net/http.rs > src/util.rs',
      'src/net/mod.rs > src/net/http.rs',
      'src/net/mod.rs > src/util.rs'
    ])
  })

  it('skips a file whose ending is the name of a built-in method', () => {
    expect(
      read({ 'a.constructor': 'x', 'b.toString': 'y', 'c.ts': "import './d'" })
    ).toEqual([])
  })

  it('reads Java, PHP, Ruby and C', () => {
    expect(
      read({
        'j/App.java':
          'package j;\nimport static j.b.Tool.run;\nclass App { Near n; String s = "Far"; }',
        'j/Near.java': 'package j;',
        'j/Far.java': 'package j;',
        'j/b/Tool.java': 'package j.b;',
        'p/A.php': '<?php\nnamespace P;\nuse P\\Q\\B;',
        'p/q/B.php': '<?php\nnamespace P\\Q;',
        'r/a.rb': "require_relative 'b'\nrequire 'lib_c'",
        'r/b.rb': '',
        'lib/lib_c.rb': '',
        'c/a.c': '#include "a.h"\n#include <x/y.h>\n#include <stdio.h>',
        'c/a.h': '',
        'include/x/y.h': ''
      })
    ).toEqual([
      'c/a.c > c/a.h',
      'c/a.c > include/x/y.h',
      'j/App.java > j/Near.java',
      'j/App.java > j/b/Tool.java',
      'p/A.php > p/q/B.php',
      'r/a.rb > lib/lib_c.rb',
      'r/a.rb > r/b.rb'
    ])
  })
})

describe('repo map: files', () => {
  it('leaves out tests, generated and foreign code', () => {
    const choice = chooseFiles(
      [
        ...entries(
          'src/a.ts',
          'src/a.test.ts',
          'tests/b.ts',
          'node_modules/x/index.js',
          'dist/a.js',
          '.github/x.js',
          'src/a.d.ts',
          'src/logo.svg',
          'package.json'
        ),
        { path: 'src/huge.js', size: 5_000_000 }
      ],
      null
    )
    expect(choice).toMatchObject({ folder: '', tests: 2, tooLarge: 1 })
    expect(choice.code.map(({ path }) => path)).toEqual(['src/a.ts'])
    expect(choice.settings.map(({ path }) => path)).toEqual(['package.json'])
  })

  it('opens a large repository with its largest folder that fits', () => {
    const many = (folder: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${folder}/f${index}.ts`)
    const all = entries(
      ...many('examples', 900),
      ...many('packages/big', 700),
      ...many('packages/small', 400)
    )
    const choice = chooseFiles(all, null)
    expect(choice.folder).toBe('packages/big')
    expect(choice.folders).toContainEqual({ folder: '', files: 2000 })
    expect(chooseFiles(all, 'packages/small').code).toHaveLength(400)
    expect(chooseFiles(all, 'gone').folder).toBe('packages/big')
    expect(chooseFiles(all, '').code).toHaveLength(MAX_FILES)
  })
})

describe('repo map: insights', () => {
  const map = mapOf({
    'a.ts': "import './b'",
    'b.ts': "import './c'",
    'c.ts': "import './b'\nimport type { D } from './d'",
    'd.ts': "import './c'",
    'e.ts': ''
  })
  const links = linksOf(map)

  it('follows a change to every file that could notice', () => {
    expect([...impactOf(links, 'd.ts')]).toEqual([
      ['d.ts', 0],
      ['c.ts', 1],
      ['b.ts', 2],
      ['a.ts', 3]
    ])
    expect(widestReach(map, links, 1)[0]).toMatchObject({ all: 3 })
    expect(neverImported(map, links)).toEqual(['a.ts', 'e.ts'])
  })

  it('finds cycles without counting types', () => {
    const cycles = cyclesOf(map)
    expect(cycles.map((files) => [...files].sort())).toEqual([['b.ts', 'c.ts']])
    expect(wayAround(links, cycles[0]!)).toHaveLength(3)
  })
})

describe('repo map: places', () => {
  it('keeps files apart and inside their folders', () => {
    const { files, bubbles } = packFiles(sampleMap.files, sampleMap.folder)
    const circles = [...files]
    expect(circles).toHaveLength(sampleMap.files.length)
    for (const [index, [, a]] of circles.entries())
      for (const [, b] of circles.slice(index + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)
    for (const bubble of bubbles)
      for (const [path, { x, y, r }] of circles)
        if (path.startsWith(`${bubble.path}/`))
          expect(Math.hypot(x - bubble.x, y - bubble.y) + r).toBeLessThan(
            bubble.r + 0.01
          )
  })

  it('gives the same map each time and routes every import', () => {
    const packing = packFiles(sampleMap.files, sampleMap.folder)
    expect(packFiles(sampleMap.files, sampleMap.folder)).toEqual(packing)
    const route = createRoutes(packing)
    for (const { source, target } of sampleMap.imports)
      for (const { x, y } of route(source, target))
        expect(Number.isFinite(x + y)).toBe(true)
  })

  it('puts every file into one group', () => {
    const groups = groupFiles(sampleMap.files, sampleMap.folder)
    const paths = groups.flatMap(({ files }) => files)
    expect(paths.sort()).toEqual(sampleMap.files.map(({ path }) => path).sort())
    expect(groups.filter(({ color }) => color !== null)).toHaveLength(8)
    expect(groupFiles([{ path: 'a.ts', lines: 1, language: '' }], '')).toEqual([
      { folder: '', files: ['a.ts'], color: 0 }
    ])
  })
})

describe('repo map: links', () => {
  it('reads names, addresses and clone commands', () => {
    const plain = { repo: 'a/b.js', ref: 'HEAD', folder: null, show: null }
    for (const text of [
      'a/b.js',
      ' https://github.com/a/b.js/ ',
      'github.com/a/b.js?tab=readme',
      'git clone git@github.com:a/b.js.git'
    ])
      expect(readRequest(text)).toEqual(plain)
    expect(readRequest('https://github.com/a/b/tree/v1/src/x%20y')).toEqual({
      repo: 'a/b',
      ref: 'v1',
      folder: 'src/x y',
      show: null
    })
    expect(readRequest('https://github.com/a/b/blob/main/x.ts')).toMatchObject({
      show: 'x.ts'
    })
    for (const text of ['', 'react', '../..', 'a/b/issues/1', 'a b/c'])
      expect(readRequest(text)).toBeNull()
  })

  it('writes a link that reads the same again', () => {
    const place = { repo: 'a/b', ref: 'x/y&z', folder: 'src', show: 'src/ü.ts' }
    expect(readPlace(writePlace(place))).toEqual(place)
    expect(
      writePlace({ repo: 'a/b', ref: 'HEAD', folder: null, show: null })
    ).toBe('#repo=a/b')
    expect(readPlace('#repo=<script>')).toBeNull()
    expect(badgeFor('a/b', 'https://x/#repo=a/b', 'https://x/b.svg')).toBe(
      '[![Map of a/b](https://x/b.svg)](https://x/#repo=a/b)'
    )
  })
})

describe('repo map: GitHub', () => {
  const { signal } = new AbortController()
  const wait = async () => {}

  it('needs two requests for a list and keeps it', async () => {
    const request = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes('/commits/')
        ? new Response('abc\n')
        : Response.json({
            truncated: true,
            tree: [
              { path: 'src', type: 'tree' },
              { path: 'src/a.ts', type: 'blob', size: 3 }
            ]
          })
    )
    const github = createGitHub(request as typeof fetch, wait)
    const listing = await github.list('a/b', 'x/y', signal)
    expect(listing).toEqual({
      commit: 'abc',
      cut: true,
      entries: [{ path: 'src/a.ts', size: 3 }]
    })
    expect(await github.list('a/b', 'x/y', signal)).toBe(listing)
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      'https://api.github.com/repos/a/b/commits/x%2Fy',
      'https://api.github.com/repos/a/b/git/trees/abc?recursive=1'
    ])
  })

  it('says why a repository cannot be read', async () => {
    const answer = (status: number, headers = {}) =>
      createGitHub(
        (async () => new Response('', { status, headers })) as typeof fetch,
        wait
      ).list('a/b', 'HEAD', signal)
    await expect(answer(404)).rejects.toMatchObject({ kind: 'missing' })
    await expect(answer(422)).rejects.toMatchObject({ kind: 'missing' })
    await expect(answer(500)).rejects.toMatchObject({ kind: 'busy' })
    await expect(
      answer(403, { 'x-ratelimit-reset': '1800000000' })
    ).rejects.toMatchObject({ kind: 'limit', until: new Date(1.8e12) })
    await expect(
      createGitHub(() => Promise.reject(new TypeError()), wait).list(
        'a/b',
        'HEAD',
        signal
      )
    ).rejects.toMatchObject({ kind: 'offline' })
  })

  it('tries a file again and gives up on a missing one', async () => {
    const answers = [429, 200]
    const urls: string[] = []
    const github = createGitHub(
      (async (url: string) => {
        urls.push(url)
        return new Response('text', { status: answers.shift() ?? 404 })
      }) as typeof fetch,
      wait
    )
    expect(await github.read('a/b', 'c', 'x #1.ts', signal)).toBe('text')
    expect(await github.read('a/b', 'c', 'gone.ts', signal)).toBeNull()
    expect(urls).toEqual([
      'https://raw.githubusercontent.com/a/b/c/x%20%231.ts',
      'https://raw.githubusercontent.com/a/b/c/x%20%231.ts',
      'https://raw.githubusercontent.com/a/b/c/gone.ts'
    ])
  })
})
