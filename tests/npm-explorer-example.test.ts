import { describe, expect, it, vi } from 'vitest'
import {
  findingsOf,
  formatBytes,
  licensesOf,
  linksOf,
  onlyThrough,
  reach,
  wayTo,
  weigh
} from '../examples/react/npm-explorer/src/insights'
import {
  readPlace,
  readRequest,
  writePlace
} from '../examples/react/npm-explorer/src/link'
import {
  createRegistry,
  readManifest
} from '../examples/react/npm-explorer/src/registry'
import {
  pick,
  resolveProject,
  resolveTree,
  type Tree
} from '../examples/react/npm-explorer/src/resolve'
import {
  countDirect,
  manifestOf,
  readProject,
  type Project
} from '../examples/react/npm-explorer/src/project'
import { ringLayout } from '../examples/react/npm-explorer/src/rings'
import { sampleTree } from '../examples/react/npm-explorer/src/sample'

type Versions = Record<string, Record<string, unknown>>

/** A registry in memory. The last version of a package is `latest`. */
function fakeNpm(packages: Record<string, Versions>) {
  const paths: string[] = []
  const request = vi.fn(async (input: RequestInfo | URL) => {
    const [name = '', wanted] = new URL(String(input)).pathname
      .slice(1)
      .split('/')
      .map(decodeURIComponent)
    paths.push(wanted ? `${name}@${wanted}` : name)
    const versions = packages[name]
    if (!versions) return new Response('"Not Found"', { status: 404 })
    if (!wanted) return Response.json({ versions })
    const version = wanted === 'latest' ? Object.keys(versions).at(-1)! : wanted
    const data = versions[version]
    return data
      ? Response.json({ name, version, license: 'MIT', ...data })
      : new Response('"version not found"', { status: 404 })
  })
  const registry = createRegistry(request as typeof fetch, async () => {})
  return { registry, request, paths }
}
const ids = (tree: Tree) => tree.packages.map(({ id }) => id).sort()

describe('npm explorer: registry', () => {
  it('reads untrusted manifests without assumptions', () => {
    expect(
      readManifest({
        name: 'a',
        version: '1.0.0',
        licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }],
        dependencies: { b: '1', fsevents: '2', broken: 3 },
        optionalDependencies: { fsevents: '2' },
        peerDependencies: { react: '*', vue: '*' },
        peerDependenciesMeta: { vue: { optional: true } },
        scripts: { postinstall: 'node x.js' },
        dist: { unpackedSize: 'big' }
      })
    ).toMatchObject({
      license: 'MIT OR Apache-2.0',
      dependencies: { b: '1' },
      peers: { react: '*' },
      optionalCount: 1,
      installScript: true,
      size: null,
      deprecated: null
    })
    expect(readManifest(null)).toMatchObject({ name: '', license: 'Unknown' })
  })

  it('asks for each address once, retries and reports the reason', async () => {
    const { registry, request } = fakeNpm({ a: { '1.0.0': {} } })
    await Promise.all([
      registry.manifest('a', 'latest'),
      registry.manifest('a', 'latest')
    ])
    await registry.manifest('a', '1.0.0')
    expect(request).toHaveBeenCalledTimes(1)
    await expect(registry.manifest('gone', 'latest')).rejects.toMatchObject({
      kind: 'missing'
    })

    const answers = [500, 429, 200]
    const flaky = createRegistry(
      async () =>
        Response.json(
          { name: 'a', version: '1.0.0' },
          { status: answers.shift() ?? 500 }
        ),
      async () => {}
    )
    expect((await flaky.manifest('a', 'latest')).version).toBe('1.0.0')
    await expect(flaky.manifest('b', 'latest')).rejects.toMatchObject({
      kind: 'busy'
    })
    const offline = createRegistry(
      () => Promise.reject(new TypeError('Failed to fetch')),
      async () => {}
    )
    await expect(offline.manifest('a', 'latest')).rejects.toMatchObject({
      kind: 'offline'
    })
  })

  it('keeps the number of parallel requests small', async () => {
    let running = 0
    let most = 0
    const registry = createRegistry(async () => {
      most = Math.max(most, ++running)
      await new Promise((done) => setTimeout(done, 1))
      running--
      return Response.json({ name: 'a', version: '1.0.0' })
    })
    await Promise.all(
      Array.from({ length: 60 }, (_, index) =>
        registry.manifest(`p${index}`, 'latest')
      )
    )
    expect(most).toBe(12)
    expect(running).toBe(0)
  })
})

describe('npm explorer: versions', () => {
  it('prefers latest, then the newest version that is not deprecated', async () => {
    const { registry, paths } = fakeNpm({
      a: {
        '1.0.0': {},
        '1.1.0': {},
        '1.2.0': { deprecated: 'broken' },
        '3.0.0-beta.1': {},
        '2.0.0': {}
      }
    })
    expect(await pick(registry, 'a', '>=1')).toBe('2.0.0')
    expect(paths).toEqual(['a@latest'])
    expect(await pick(registry, 'a', '^1.0.0')).toBe('1.1.0')
    expect(await pick(registry, 'a', '1.2.0')).toBe('1.2.0')
    expect(await pick(registry, 'a', '~1.2.0')).toBe('1.2.0')
    await expect(pick(registry, 'a', '^9.0.0')).rejects.toMatchObject({
      kind: 'missing'
    })
  })

  it('asks only once for a package that is not on npm', async () => {
    const { registry, paths } = fakeNpm({})
    await expect(
      pick(registry, '@corp/secret', '^1.0.0')
    ).rejects.toMatchObject({ kind: 'missing' })
    expect(paths).toEqual(['@corp/secret@latest'])
  })

  it('reuses versions, follows cycles, aliases and peers, and keeps gaps', async () => {
    const { registry } = fakeNpm({
      app: {
        '1.0.0': {
          dependencies: {
            left: '^1.0.0',
            right: '^1.0.0',
            old: 'npm:shared@^1.0.0',
            fork: 'github:someone/fork',
            '@corp/secret': '^1.0.0'
          },
          peerDependencies: { host: '*' }
        }
      },
      left: { '1.0.0': { dependencies: { shared: '1.0.0', right: '*' } } },
      right: { '1.0.0': { dependencies: { shared: '^2.0.0', left: '*' } } },
      shared: { '1.0.0': {}, '1.5.0': {}, '2.0.0': {} },
      host: { '4.0.0': {} }
    })
    const tree = await resolveTree(registry, 'app', 'latest')
    expect(ids(tree)).toEqual([
      '@corp/secret@^1.0.0',
      'app@1.0.0',
      'fork@github:someone/fork',
      'host@4.0.0',
      'left@1.0.0',
      'right@1.0.0',
      'shared@1.0.0',
      'shared@1.5.0',
      'shared@2.0.0'
    ])
    expect(tree.requirements).toHaveLength(10)
    expect(tree.requirements.filter(({ peer }) => peer)).toMatchObject([
      { target: 'host@4.0.0' }
    ])
    expect(new Set(tree.requirements.map(({ id }) => id)).size).toBe(10)
    expect(
      findingsOf(tree).map(({ id, packages }) => [id, packages.length])
    ).toEqual([
      ['versions', 3],
      ['unknown', 2]
    ])
  })

  it('stops at the limit, on request and without a connection', async () => {
    const { registry } = fakeNpm({
      app: { '1.0.0': { dependencies: { a: '*', b: '*', c: '*' } } },
      a: { '1.0.0': {} },
      b: { '1.0.0': {} },
      c: { '1.0.0': {} }
    })
    const cut = await resolveTree(registry, 'app', 'latest', { limit: 3 })
    expect(cut.cut).toBe(true)
    expect(cut.packages).toHaveLength(3)
    const known = new Set(ids(cut))
    expect(cut.requirements.every(({ target }) => known.has(target))).toBe(true)
    await expect(
      resolveTree(registry, 'app', 'latest', { signal: AbortSignal.abort() })
    ).rejects.toThrow()

    // A tree with silent gaps would be wrong, so a lost connection is an error.
    const online = fakeNpm({
      app: { '1.0.0': { dependencies: { a: '*' } } }
    }).request
    const lost = createRegistry(
      (input, init) =>
        String(input).includes('/app/')
          ? online(input, init)
          : Promise.reject(new TypeError('Failed to fetch')),
      async () => {}
    )
    await expect(resolveTree(lost, 'app', 'latest')).rejects.toMatchObject({
      kind: 'offline'
    })
  })
})

describe('npm explorer: what the panel says', () => {
  const links = linksOf(sampleTree)
  const idOf = (name: string) =>
    sampleTree.packages.find((entry) => entry.name === name)!.id

  it('finds the way to a package and what goes away with it', () => {
    const tar = idOf('tar')
    expect(wayTo(sampleTree, links, tar).map(({ target }) => target)).toEqual([
      idOf('tar-pack'),
      tar
    ])
    expect(wayTo(sampleTree, links, sampleTree.root)).toEqual([])
    const gone = onlyThrough(sampleTree, links, idOf('tar-pack'))
    expect(gone.map(({ id }) => id)).toContain(tar)
    expect(weigh(gone).packages).toBeLessThan(sampleTree.packages.length)
    expect(onlyThrough(sampleTree, links, sampleTree.root)).toHaveLength(
      sampleTree.packages.length
    )
    expect(reach(links, sampleTree.root, 'from').size).toBe(
      sampleTree.packages.length
    )
    expect(
      licensesOf(sampleTree).reduce(
        (sum, [, entries]) => sum + entries.length,
        0
      )
    ).toBe(sampleTree.packages.length)
  })

  it('writes sizes for people', () => {
    expect(
      [0, 400, 41_200, 999_600, 2_650_000, 31_000_000].map(formatBytes)
    ).toEqual(['0 kB', '<1 kB', '41 kB', '1.0 MB', '2.6 MB', '31 MB'])
  })

  it('puts each level on a ring without overlaps', async () => {
    const radius = 10
    const nodes = sampleTree.packages.map(({ id, depth }) => ({
      id,
      key: id,
      data: { depth, radius }
    }))
    const { positions } = await ringLayout.run({
      nodes,
      edges: sampleTree.requirements
    } as never)
    const rings = new Map<number, number>()
    positions.forEach(({ position }, index) => {
      const { depth } = nodes[index]!.data
      const distance = Math.hypot(position.x, position.y)
      expect(distance).toBeCloseTo(rings.get(depth) ?? distance, 5)
      rings.set(depth, distance)
      for (const other of positions.slice(index + 1))
        expect(
          Math.hypot(
            position.x - other.position.x,
            position.y - other.position.y
          )
        ).toBeGreaterThan(radius * 2)
    })
    expect(rings.get(0)).toBe(0)
  })
})

describe('npm explorer: links and names', () => {
  it('reads what people paste', () => {
    const latest = (name: string) => ({ name, version: 'latest' })
    expect(readRequest(' react ')).toEqual(latest('react'))
    expect(readRequest('@babel/core')).toEqual(latest('@babel/core'))
    expect(readRequest('npm install @babel/core@^7')).toEqual({
      name: '@babel/core',
      version: '^7'
    })
    expect(
      readRequest('https://www.npmjs.com/package/express/v/4.18.2')
    ).toEqual({ name: 'express', version: '4.18.2' })
    expect(readRequest('https://www.npmjs.com/package/vue?x=1')).toEqual(
      latest('vue')
    )
    for (const bad of ['', 'two words', '../secret', '<b>', 'a/b', '@x'])
      expect(readRequest(bad)).toBeNull()
  })

  it('restores a place from its link', () => {
    const place = { name: '@babel/core', version: '7.1.0', show: 'ms@2.1.3' }
    const link = writePlace(place)
    expect(link).toBe('#package=@babel/core@7.1.0&show=ms@2.1.3')
    expect(readPlace(link)).toEqual(place)
    const build = { name: 'a', version: '1.0.0+b&c', show: null }
    expect(readPlace(writePlace(build))).toEqual({
      ...build,
      version: '1.0.0+b&c'
    })
    expect(readPlace('#other')).toBeNull()
  })
})

describe('npm explorer: your own package.json', () => {
  it('says what is wrong with a file', () => {
    expect(readProject('{')).toMatch(/not valid JSON/)
    expect(readProject('null')).toMatch(/no dependencies/)
    expect(readProject('{"name":"a"}')).toMatch(/no dependencies/)
    expect(readProject('{"lockfileVersion":3}')).toMatch(/lock file/)
    expect(readProject(' '.repeat(1_000_001))).toMatch(/too large/)
  })

  it('asks npm only for names and keeps private packages as gaps', async () => {
    const { registry, paths } = fakeNpm({
      lib: { '1.0.0': {}, '2.0.0': {} },
      tool: { '1.0.0': {} },
      // A public package that happens to have the name of the project.
      shop: { '9.0.0': {} }
    })
    const project = readProject(
      JSON.stringify({
        name: 'shop',
        version: '9.0.0',
        description: 'secret plan',
        scripts: { postinstall: 'secret' },
        dependencies: {
          lib: '^1.0.0',
          '@corp/secret': '^1.0.0',
          fork: 'git+https://token@example.com/fork.git',
          '../up': '1',
          shop: '*'
        },
        devDependencies: { tool: '*' }
      })
    ) as Project
    expect(countDirect(manifestOf(project, false))).toBe(5)
    expect(countDirect(manifestOf(project, true))).toBe(6)
    const tree = await resolveProject(registry, manifestOf(project, false))
    expect(tree.root).toBe('shop (package.json)')
    expect(ids(tree)).toEqual([
      '../up@1',
      '@corp/secret@^1.0.0',
      'fork@git+https://token@example.com/fork.git',
      'lib@1.0.0',
      'shop (package.json)',
      'shop@9.0.0'
    ])
    expect(new Set(paths.map((path) => path.replace(/(?<=.)@.*/, '')))).toEqual(
      new Set(['lib', '@corp/secret', 'shop'])
    )
    expect(findingsOf(tree).map(({ id }) => id)).toEqual([
      'versions',
      'unknown'
    ])
    const all = await resolveProject(registry, manifestOf(project, true))
    expect(ids(all)).toContain('tool@1.0.0')
  })
})
