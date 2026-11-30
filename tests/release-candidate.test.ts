import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  canonicalJson,
  checkArtifactEvidence,
  checkPackedCandidate,
  checkVersionedFamily,
  contentDigest,
  parseCandidateArgs,
  publishOrder,
  renderReactCandidateReadme
} from '../scripts/release-candidate-lib.mjs'

const version = '0.1.0-alpha.0'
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
  it('pins the packed React README to the version and source link', () => {
    const revision = '3947e75f813ebe45138cadd0cc77aeb81baa8f18'
    const repository = 'https://github.com/kwitosse/graphspotlight'
    const readme = `# React Package\n\n[Guide](${repository}/blob/main/docs/getting-started/react.md)\n`
    const packedReadme = renderReactCandidateReadme(readme, {
      version,
      revision
    })
    expect(packedReadme).toContain(`Package version: \`${version}\``)
    expect(packedReadme).toContain(`${repository}/tree/${revision}`)
    expect(packedReadme).toContain(
      `${repository}/blob/${revision}/docs/getting-started/react.md`
    )
    expect(packedReadme).not.toContain('/blob/main/')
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
    expect(config.fixed).toEqual([['@graphspotlight/*']])
    expect(config.access).toBe('public')
    expect(mode.mode).toBe('pre')
    expect(mode.tag).toBe('alpha')
    const published = readdirSync('packages', { withFileTypes: true })
      .filter((folder) => folder.isDirectory())
      .map((folder) =>
        JSON.parse(readFileSync(`packages/${folder.name}/package.json`, 'utf8'))
      )
      .filter((manifest) => !manifest.private)
    expect(mode.initialVersions).toEqual(
      Object.fromEntries(published.map(({ name, version }) => [name, version]))
    )
    expect(new Set(Object.values(mode.initialVersions))).toEqual(
      new Set(['0.0.0'])
    )
  })
})
