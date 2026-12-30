import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  baseCandidateReadmePackages,
  candidateRepositoryMetadata,
  canonicalJson,
  checkArtifactEvidence,
  checkPackedCandidate,
  checkPackedReleaseBoundary,
  checkReleaseBoundary,
  checkVersionedFamily,
  contentDigest,
  parseCandidateArgs,
  parseChangeset,
  movePublishedChangesets,
  pendingChangesets,
  publishOrder,
  renderCandidateReadme,
  verifyPublicReleaseRepository,
  verifyPublicRepository
} from '../scripts/release-candidate-lib.mjs'

import {
  mitLicense,
  packageRepositoryMetadata
} from '../scripts/package-metadata.mjs'

const version = '0.1.0-alpha.0'
const revision = '3947e75f813ebe45138cadd0cc77aeb81baa8f18'
const repository = 'https://github.com/release-fixtures/neutral-graph-kit'
const pre = {
  mode: 'pre',
  tag: 'alpha',
  initialVersions: {
    '@graphspotlight/core': '0.0.0',
    '@graphspotlight/engine': '0.0.0'
  }
}
const names = ['@graphspotlight/core', '@graphspotlight/engine']
const packed = () => [
  { name: '@graphspotlight/core', version },
  {
    name: '@graphspotlight/engine',
    version,
    dependencies: { '@graphspotlight/core': version, graphology: '^0.26.0' }
  }
]

describe('release candidate rehearsal', () => {
  it.each(baseCandidateReadmePackages)(
    'pins the packed %s README to the version and source links',
    (packageFolder) => {
      const root = new URL('../', import.meta.url)
      const readme = readFileSync(
        new URL(`packages/${packageFolder}/README.md`, root),
        'utf8'
      )
      const packedReadme = renderCandidateReadme(readme, {
        packageFolder,
        version,
        revision,
        repository,
        resolveSourceKind(sourcePath: string) {
          const stat = statSync(new URL(sourcePath, root))
          return stat.isDirectory() ? 'tree' : 'blob'
        }
      })
      expect(packedReadme).toContain(`Package version: \`${version}\``)
      expect(packedReadme).toContain(`${repository}/tree/${revision}`)
      expect(packedReadme).toContain(`${repository}/blob/${revision}/docs/`)
      expect(packedReadme).not.toMatch(/\]\(\.\.\/|\/(blob|tree)\/main\//)
      if (packageFolder === 'react') {
        expect(packedReadme).toContain(
          `${repository}/blob/${revision}/examples/react/README.md`
        )
        expect(packedReadme).toContain(
          `${repository}/blob/${revision}/docs/getting-started/react.md`
        )
      }
    }
  )

  it('retains source labels and revision but emits no repository links by default', () => {
    const source =
      '# Core\n\n[Graph model](../../docs/model.md) and [MIT](https://opensource.org/license/mit).\n'
    const output = renderCandidateReadme(source, {
      packageFolder: 'core',
      version,
      revision,
      resolveSourceKind: () => 'blob'
    })
    expect(output).toContain('Source revision: `' + revision + '`.')
    expect(output).toContain(
      'Graph model and [MIT](https://opensource.org/license/mit)'
    )
    expect(output).not.toContain('docs/model.md')
  })

  it('requires the anonymous destination to be public and contain the exact revision', async () => {
    const urls: string[] = []
    const metadata = {
      private: false,
      visibility: 'public',
      full_name: 'release-fixtures/neutral-graph-kit'
    }
    async function mock(url: string, options: RequestInit) {
      expect(options.redirect).toBe('error')
      expect(new Headers(options.headers).has('authorization')).toBe(false)
      urls.push(url)
      return Response.json(
        url.includes('/commits/') ? { sha: revision } : metadata
      )
    }
    await expect(
      verifyPublicRepository(repository, revision, mock)
    ).resolves.toBe(repository)
    expect(urls).toEqual([
      'https://api.github.com/repos/release-fixtures/neutral-graph-kit',
      'https://api.github.com/repos/release-fixtures/neutral-graph-kit/commits/' +
        revision
    ])
    await expect(
      verifyPublicRepository(repository, revision, async () =>
        Response.json({ ...metadata, private: true })
      )
    ).rejects.toThrow('must be public')
    await expect(
      verifyPublicRepository(
        repository,
        revision,
        async () => new Response(null, { status: 404 })
      )
    ).rejects.toThrow('accessible anonymously')
    await expect(
      verifyPublicRepository(repository, revision, async (url: string) =>
        Response.json(
          url.includes('/commits/') ? { sha: 'b'.repeat(40) } : metadata
        )
      )
    ).rejects.toThrow('exact source revision')
    const unexpected = async () => {
      throw new Error('unexpected network request')
    }
    for (const candidate of [
      'https://github.com/kwitosse/graphspotlight',
      'https://token@github.com/fixture/graph',
      'https://github.com/fixture/..',
      'https://github.com/fixture/graph/issues',
      'https://github.com.evil.test/fixture/graph',
      'https://github.com/fixture/graph?token=1'
    ])
      await expect(
        verifyPublicRepository(candidate, revision, unexpected)
      ).rejects.toThrow(/canonical HTTPS|excluded release content/)
    expect(
      parseCandidateArgs(['--public-repository', repository]).publicRepository
    ).toBe(repository)
  })

  describe('pinned public release', () => {
    const slug = 'kwitosse/graphspotlight'
    const url = `https://github.com/${slug}`
    const api = `https://api.github.com/repos/${slug}`
    const publicRepo = {
      id: 1476540846,
      private: false,
      visibility: 'public',
      full_name: slug
    }
    const verified = () =>
      verifyPublicReleaseRepository(revision, async (endpoint: string) =>
        Response.json(endpoint === api ? publicRepo : { sha: revision })
      )

    it('opts in without accepting a configurable or unverified repository', async () => {
      expect(parseCandidateArgs(['--public-release']).publicRelease).toBe(true)
      expect(parseCandidateArgs([]).publicRelease).toBeUndefined()
      expect(() =>
        parseCandidateArgs([
          '--public-release',
          '--public-repository',
          repository
        ])
      ).toThrow('cannot be combined')
      expect(candidateRepositoryMetadata('core')).toEqual({})
      expect(() => candidateRepositoryMetadata('core', url)).toThrow(
        'excluded release content'
      )
      const profile = await verified()
      expect(() => candidateRepositoryMetadata('core', { ...profile })).toThrow(
        'verified public release profile'
      )
      expect(candidateRepositoryMetadata('core', profile)).toEqual(
        packageRepositoryMetadata('core', url)
      )
    })

    it('queries the pinned identity and exact revision anonymously', async () => {
      const requests: string[] = []
      await verifyPublicReleaseRepository(
        revision,
        async (endpoint: string, opts: RequestInit) => {
          requests.push(endpoint)
          expect(opts.credentials).toBe('omit')
          expect(opts.redirect).toBe('error')
          expect(new Headers(opts.headers).has('authorization')).toBe(false)
          return Response.json(
            endpoint === api ? publicRepo : { sha: revision }
          )
        }
      )
      expect(requests).toEqual([api, `${api}/commits/${revision}`])
    })

    it('fails closed on visibility, wrong repository, replacement, or missing revision', async () => {
      for (const [payload, message] of [
        [{ ...publicRepo, private: true }, 'must be public'],
        [{ ...publicRepo, visibility: 'internal' }, 'must be public'],
        [
          { ...publicRepo, full_name: 'other/graphspotlight' },
          'must be public'
        ],
        [{ ...publicRepo, id: 1 }, 'repository ID must match']
      ] as const) {
        const requests: string[] = []
        await expect(
          verifyPublicReleaseRepository(revision, async (endpoint: string) => {
            requests.push(endpoint)
            return Response.json(payload)
          })
        ).rejects.toThrow(message)
        expect(requests).toEqual([api])
      }
      await expect(
        verifyPublicReleaseRepository(
          revision,
          async () => new Response(null, { status: 404 })
        )
      ).rejects.toThrow('accessible anonymously')
      await expect(
        verifyPublicReleaseRepository(revision, async (endpoint: string) =>
          endpoint === api
            ? Response.json(publicRepo)
            : new Response(null, { status: 404 })
        )
      ).rejects.toThrow('accessible anonymously')
      await expect(
        verifyPublicReleaseRepository(revision, async (endpoint: string) =>
          Response.json(endpoint === api ? publicRepo : { sha: 'b'.repeat(40) })
        )
      ).rejects.toThrow('exact source revision')
    })

    it('limits the repo coordinates to the verified metadata and generated README', async () => {
      const profile = await verified()
      const manifest = {
        name: '@graphspotlight/core',
        version,
        ...candidateRepositoryMetadata('core', profile)
      }
      const readme = {
        source: '# Core\n\n[Graph model](../../docs/model.md)\n',
        resolveSourceKind: () => 'blob'
      }
      const options = {
        packageFolder: 'core',
        version,
        revision,
        repository: profile,
        ...readme
      }
      const generated = renderCandidateReadme(readme.source, options)
      expect(generated).toContain(`${url}/blob/${revision}/docs/model.md`)
      const files = new Map([
        ['package/LICENSE', Buffer.from(mitLicense)],
        ['package/package.json', Buffer.from(JSON.stringify(manifest))],
        ['package/README.md', Buffer.from(generated)],
        ['package/dist/index.js', Buffer.from('export {}')]
      ])
      expect(() =>
        checkPackedReleaseBoundary(manifest, files, profile, readme)
      ).not.toThrow()
      expect(() => checkPackedReleaseBoundary(manifest, files)).toThrow(
        'unexpected repository'
      )
      expect(() =>
        checkPackedReleaseBoundary(manifest, files, profile)
      ).toThrow('original source')

      for (const [path, bytes, message] of [
        ['package/dist/index.js', url, 'excluded release content'],
        [
          'package/dist/index.d.ts.map',
          encodeURIComponent(url),
          'excluded release content'
        ],
        ['package/README.md', generated + url, 'generated public links']
      ]) {
        expect(() =>
          checkPackedReleaseBoundary(
            manifest,
            new Map([...files, [path, Buffer.from(bytes)]]),
            profile,
            readme
          )
        ).toThrow(message)
      }
      for (const homepage of [
        manifest.homepage,
        'https://github.com/fixture/graph-tool-research'
      ]) {
        const different = { ...manifest, description: homepage }
        expect(() =>
          checkPackedReleaseBoundary(
            different,
            new Map([
              ...files,
              ['package/package.json', Buffer.from(JSON.stringify(different))]
            ]),
            profile,
            readme
          )
        ).toThrow(
          /generated metadata URL|excluded release content|manifest differs/
        )
      }
      expect(() =>
        checkPackedReleaseBoundary(
          {
            ...manifest,
            homepage: 'https://github.com/kwitosse/private-fixture'
          },
          files,
          profile,
          readme
        )
      ).toThrow('unexpected homepage')
      expect(() =>
        renderCandidateReadme(readme.source, {
          ...options,
          revision: 'b'.repeat(40)
        })
      ).toThrow('revision differs')
      expect(() => renderCandidateReadme(readme.source + url, options)).toThrow(
        'excluded release content'
      )
      expect(() =>
        renderCandidateReadme(
          '# Core\n\n[Archive](../../docs/compare/old.md)\n',
          options
        )
      ).toThrow('excluded release content')
    })
  })

  it('checks metadata, names, license, notices and individual packed contents', () => {
    const manifest = {
      name: '@graphspotlight/core',
      files: ['LICENSE', 'dist/NOTICE.txt']
    }
    const files = new Map([
      ['package/LICENSE', Buffer.from(mitLicense)],
      ['package/dist/NOTICE.txt', Buffer.from('Original attribution')],
      ['package/dist/index.js', Buffer.from('export {}')]
    ])
    expect(() => checkPackedReleaseBoundary(manifest, files)).not.toThrow()
    const publicManifest = {
      ...manifest,
      ...packageRepositoryMetadata('core', repository)
    }
    expect(() =>
      checkPackedReleaseBoundary(publicManifest, files, repository)
    ).not.toThrow()
    expect(() => checkPackedReleaseBoundary(publicManifest, files)).toThrow(
      'unexpected repository'
    )
    expect(() =>
      checkPackedReleaseBoundary(
        {
          ...publicManifest,
          repository: {
            ...publicManifest.repository,
            directory: 'packages/another-package'
          }
        },
        files,
        repository
      )
    ).toThrow('unexpected repository')
    expect(() =>
      checkPackedReleaseBoundary(
        { ...manifest, name: '@graphspotlight/../core' },
        files
      )
    ).toThrow('Invalid package folder')
    expect(() =>
      checkPackedReleaseBoundary(
        manifest,
        new Map([...files].filter(([path]) => !path.endsWith('NOTICE.txt')))
      )
    ).toThrow('missing dist/NOTICE.txt')
    for (const [location, bytes] of [
      [
        'package/dist/index.js',
        'https://raw.githubusercontent.com/KWITOSSE/GraphSpotlight/main/a'
      ],
      [
        'package/dist/index.d.ts.map',
        'https%3A%2F%2Fgithub.com%2Fkwitosse%2Fgraphspotlight'
      ],
      ['package/dist/compare/yfiles.html', 'standalone document'],
      ['package/README.md', '[raw copy](../research/raw-exports/item)']
    ])
      expect(() =>
        checkPackedReleaseBoundary(
          manifest,
          new Map([...files, [location, Buffer.from(bytes)]])
        )
      ).toThrow('excluded release content')
    expect(() =>
      checkReleaseBoundary(
        'package/README.md',
        'Compare two graphs and preserve graph positions.'
      )
    ).not.toThrow()
    const starters =
      'https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters'
    const guide = (link: string) => () =>
      checkReleaseBoundary('package/GUIDE.md', `[Open the starter](${link})`)
    expect(guide(`${starters}/react`)).not.toThrow()
    expect(guide(`${starters}/private`)).toThrow('excluded release content')
  })

  it('links a validated directory to the pinned source tree', () => {
    expect(
      renderCandidateReadme('# Core\n\n[Examples](../../examples/react)\n', {
        packageFolder: 'core',
        version,
        revision,
        repository,
        resolveSourceKind: () => 'tree'
      })
    ).toContain(`${repository}/tree/${revision}/examples/react`)
  })

  it('rejects README links absent from the selected revision', () => {
    expect(() =>
      renderCandidateReadme(
        '# Core Package\n\n[Missing](../../docs/missing.md)\n',
        {
          packageFolder: 'core',
          version,
          revision,
          resolveSourceKind: () => undefined
        }
      )
    ).toThrow('core README: missing docs/missing.md')
  })

  it('parses output directory and options', () => {
    expect(
      parseCandidateArgs(['--', 'out', '--expect', version, '--skip-consumer'])
    ).toEqual({
      outDir: 'out',
      expect: version,
      ref: 'HEAD',
      consumer: false,
      allowDirty: false
    })
    expect(() => parseCandidateArgs(['--expect'])).toThrow('requires a value')
    expect(() => parseCandidateArgs(['--expect', 'next'])).toThrow('SemVer')
    expect(() => parseCandidateArgs(['--publish'])).toThrow('Unknown option')
    expect(() => parseCandidateArgs(['a', 'b'])).toThrow('Only one')
  })

  it('accepts only a prerelease on the configured tag', () => {
    expect(
      checkVersionedFamily({ family: { version }, pre, expected: version })
    ).toBe(version)
    expect(() =>
      checkVersionedFamily({ family: { version: '0.1.0' }, pre })
    ).toThrow('refusing a stable version')
    expect(() =>
      checkVersionedFamily({ family: { version: '0.1.0-beta.0' }, pre })
    ).toThrow('"alpha" prerelease')
    expect(() =>
      checkVersionedFamily({
        family: { version },
        pre,
        expected: '0.1.0-alpha.1'
      })
    ).toThrow('Expected candidate')
  })

  it('refuses to reuse or precede the published version', () => {
    const next = '0.1.0-alpha.1'
    expect(
      checkVersionedFamily({
        family: { version: next },
        pre,
        published: version
      })
    ).toBe(next)
    for (const published of [version, next])
      expect(() =>
        checkVersionedFamily({ family: { version }, pre, published })
      ).toThrow('must be newer than the published')
  })

  it('releases only changesets added after the published version', () => {
    const released = { ...pre, changesets: ['first'] }
    expect(pendingChangesets(['first', 'second'], released)).toEqual(['second'])
    expect(() => pendingChangesets(['first'], released)).toThrow(
      'No unpublished changesets'
    )
    expect(() => pendingChangesets(['second'], released)).toThrow(
      'Published changesets must be kept: first'
    )
  })

  it('moves published changesets before Changesets reads them', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'graphora-changesets-'))
    try {
      for (const id of ['first', 'second'])
        writeFileSync(path.join(directory, `${id}.md`), id)
      writeFileSync(
        path.join(directory, 'pre.json'),
        JSON.stringify({ mode: 'pre', tag: 'alpha', changesets: ['first'] })
      )
      await movePublishedChangesets(directory)
      expect(readdirSync(directory).sort()).toEqual([
        'pre',
        'pre.json',
        'second.md'
      ])
      expect(readdirSync(path.join(directory, 'pre'))).toEqual(['first.md'])
      // Without `changesets`, Changesets has nothing left to move.
      expect(
        JSON.parse(readFileSync(path.join(directory, 'pre.json'), 'utf8'))
      ).toEqual({ mode: 'pre', tag: 'alpha' })
    } finally {
      rmSync(directory, { recursive: true })
    }
  })

  it('accepts changesets that ship in no package', () => {
    expect(parseChangeset('recipe', '---\n---\n\nRecipe only.\n')).toEqual({
      id: 'recipe',
      summary: 'Recipe only.',
      packaged: false
    })
    expect(
      parseChangeset('fix', "---\n'@graphspotlight/core': patch\n---\n\nFix.\n")
    ).toEqual({ id: 'fix', summary: 'Fix.', packaged: true })
    expect(() => parseChangeset('bad', 'No front matter')).toThrow(
      'bad.md: missing changeset front matter'
    )
  })

  it('requires exact family pins and every tarball', () => {
    expect(() =>
      checkPackedCandidate(packed(), { version, names })
    ).not.toThrow()
    const loose = packed()
    loose[1].dependencies!['@graphspotlight/core'] = `^${version}`
    expect(() => checkPackedCandidate(loose, { version, names })).toThrow(
      'pin the family version'
    )
    const unresolved = packed()
    unresolved[1].dependencies!['@graphspotlight/core'] = 'workspace:*'
    expect(() => checkPackedCandidate(unresolved, { version, names })).toThrow(
      'unresolved'
    )
    expect(() =>
      checkPackedCandidate(packed().slice(1), { version, names })
    ).toThrow('Missing tarballs: @graphspotlight/core')
    expect(() =>
      checkPackedCandidate([...packed(), packed()[0]], { version, names })
    ).toThrow('Duplicate')
    const stale = packed()
    stale[0].version = '0.0.0'
    expect(() => checkPackedCandidate(stale, { version, names })).toThrow(
      'wrong version'
    )
  })

  it('requires the checked artifact identities and hashes to match the release output', () => {
    const packages = ['angular', 'svelte'].map((binding) => ({
      name: `@graphspotlight/${binding}`,
      version,
      sha256: createHash('sha256').update(binding).digest('hex')
    }))
    const [angular, svelte] = packages
    const peer = { name: '@angular/core', version: '20.3.0' }
    expect(() =>
      checkArtifactEvidence(packages, [...packages, peer])
    ).not.toThrow()
    expect(() => checkArtifactEvidence(packages, [angular, peer])).toThrow(
      'Missing checked artifact: @graphspotlight/svelte'
    )
    expect(() =>
      checkArtifactEvidence(packages, [
        angular,
        { ...svelte, version: '0.0.0' }
      ])
    ).toThrow('@graphspotlight/svelte: checked artifact version mismatch')
    const changed = {
      ...svelte,
      sha256: createHash('sha256').update('changed bytes').digest('hex')
    }
    expect(() => checkArtifactEvidence([angular, changed], packages)).toThrow(
      '@graphspotlight/svelte: checked artifact SHA-256 mismatch'
    )
  })

  it('publishes dependencies before dependents and rejects cycles', () => {
    const family = [
      {
        name: '@graphspotlight/react',
        dependencies: { '@graphspotlight/engine': version }
      },
      {
        name: '@graphspotlight/engine',
        dependencies: { '@graphspotlight/core': version }
      },
      { name: '@graphspotlight/core' }
    ]
    expect(publishOrder(family)).toEqual([
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/react'
    ])
    expect(() =>
      publishOrder([
        { name: 'a', dependencies: { b: '1' } },
        { name: 'b', dependencies: { a: '1' } }
      ])
    ).toThrow('cycle')
  })

  it('digests contents independent of manifest key order', () => {
    const files = (manifest: object) =>
      new Map([
        ['package/package.json', Buffer.from(JSON.stringify(manifest))],
        ['package/dist/index.js', Buffer.from('export {}')]
      ])
    const a = contentDigest(
      files({ name: 'x', deps: { b: 1, a: 2 } }),
      createHash
    )
    const b = contentDigest(
      files({ deps: { a: 2, b: 1 }, name: 'x' }),
      createHash
    )
    const c = contentDigest(
      files({ name: 'x', deps: { a: 3, b: 1 } }),
      createHash
    )
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(canonicalJson({ b: [1, { d: 1, c: 2 }], a: null })).toBe(
      '{"a":null,"b":[1,{"c":2,"d":1}]}'
    )
  })

  it('keeps the repository in alpha prerelease mode for the fixed family', () => {
    const config = JSON.parse(readFileSync('.changeset/config.json', 'utf8'))
    const mode = JSON.parse(readFileSync('.changeset/pre.json', 'utf8'))
    expect(config.access).toBe('public')
    expect(mode.mode).toBe('pre')
    expect(mode.tag).toBe('alpha')
    const published = readdirSync('packages', { withFileTypes: true })
      .filter((folder) => folder.isDirectory())
      .map((folder) =>
        JSON.parse(readFileSync(`packages/${folder.name}/package.json`, 'utf8'))
      )
      .filter((manifest) => !manifest.private)
    expect(config.fixed).toEqual([published.map(({ name }) => name).sort()])
    expect(mode.initialVersions).toEqual(
      Object.fromEntries(published.map(({ name, version }) => [name, version]))
    )
    expect(new Set(Object.values(mode.initialVersions))).toEqual(
      new Set(['0.0.0'])
    )
  })
})
