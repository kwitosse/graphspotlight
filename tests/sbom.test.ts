import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSbom, packageUrl } from '../scripts/sbom.mjs'

const read = (file: string) =>
  JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const integrity = `sha512-${Buffer.alloc(64, 1).toString('base64')}`
const entry = (name: string, version: string, rest = {}) => ({
  manifest: { name, version, license: 'MIT', ...rest },
  integrity
})
const release = {
  revision: 'a'.repeat(40),
  timestamp: '2026-01-01T00:00:00.000Z',
  family: [
    entry('@graphspotlight/core', '1.0.0'),
    entry('@graphspotlight/layouts', '1.0.0', {
      dependencies: { '@graphspotlight/core': '1.0.0', 'd3-force': '^3.0.0' },
      peerDependencies: { react: '>=18' }
    })
  ],
  thirdParty: [entry('d3-force', '3.0.0', { license: '(MIT OR ISC)' })]
}

describe('bill of materials', () => {
  it('records packages, licenses, hashes and the dependency graph', () => {
    const sbom = createSbom(release)
    const layouts = sbom.components.find(
      ({ name }) => name === '@graphspotlight/layouts'
    )!
    expect(layouts.purl).toBe('pkg:npm/%40graphspotlight/layouts@1.0.0')
    expect(layouts.hashes).toEqual([
      { alg: 'SHA-512', content: '01'.repeat(64) }
    ])
    expect(layouts.properties).toEqual([
      { name: 'graphspotlight:peerDependency:react', value: '>=18' }
    ])
    expect(
      sbom.components.find(({ name }) => name === 'd3-force')!.licenses
    ).toEqual([{ expression: 'MIT OR ISC' }])
    expect(
      sbom.dependencies.find(({ ref }) => ref === layouts.purl)!.dependsOn
    ).toEqual([
      'pkg:npm/%40graphspotlight/core@1.0.0',
      'pkg:npm/d3-force@3.0.0'
    ])
  })

  it('refuses a missing dependency, license or mixed versions', () => {
    expect(() => createSbom({ ...release, thirdParty: [] })).toThrow(
      'Missing dependency d3-force'
    )
    expect(() =>
      createSbom({
        ...release,
        thirdParty: [entry('d3-force', '3.0.0', { license: undefined })]
      })
    ).toThrow('has no license')
    expect(() =>
      createSbom({
        ...release,
        family: [...release.family, entry('@graphspotlight/react', '1.0.1')]
      })
    ).toThrow('share one version')
  })

  it('exists for the published version', () => {
    const { version, revision } = read('../release/published.json')
    const sbom = read(`../release/sbom/${version}.cdx.json`)
    expect(JSON.stringify(sbom.metadata)).toContain(revision)
    expect(
      sbom.components.map((component: { purl: string }) => component.purl)
    ).toContain(packageUrl('@graphspotlight/core', version))
  })
})
