import { readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'
import { mitLicense, packageMetadata } from '../scripts/package-metadata.mjs'
import {
  inspectGraphoraArtifact,
  validateArtifactVersions
} from '../scripts/artifact-inspection.mjs'

const packed = {
  ...packageMetadata('example'),
  name: '@graphspotlight/example',
  main: './dist/index.js',
  types: './dist/index.d.ts',
  exports: { '.': { import: './dist/index.js', types: './dist/index.d.ts' } }
}
const files = new Set([
  'package/dist/index.js',
  'package/dist/index.d.ts',
  'package/LICENSE'
])
describe('packed public entrypoint inspection', () => {
  it('validates original dependency ranges before local overrides can mask a wrong version', () => {
    const owner = {
      name: 'owner',
      version: '1.0.0',
      dependencies: { dep: '^2.0.0' }
    }
    expect(
      validateArtifactVersions([owner, { name: 'dep', version: '2.1.0' }])
    ).toHaveLength(1)
    expect(() =>
      validateArtifactVersions([owner, { name: 'dep', version: '3.0.0' }])
    ).toThrow('incompatible')
    expect(() => validateArtifactVersions([owner])).toThrow('missing')
    expect(() =>
      validateArtifactVersions([
        { name: 'peer', version: '1.0.0', peerDependencies: { react: '>=18' } },
        { name: 'react', version: '17.0.0' }
      ])
    ).toThrow('incompatible')
  })
  it('accepts complete runtime and declaration artifacts without dependencies', () => {
    expect(() =>
      inspectGraphoraArtifact(packed, files, () => mitLicense)
    ).not.toThrow()
  })
  it('rejects unlicensed, inconsistent or missing packed legal metadata', () => {
    expect(() =>
      inspectGraphoraArtifact(
        { ...packed, license: undefined },
        files,
        () => mitLicense
      )
    ).toThrow('invalid license')
    expect(() =>
      inspectGraphoraArtifact(packed, files, () => 'wrong license')
    ).toThrow('divergent')
    expect(() =>
      inspectGraphoraArtifact(
        packed,
        new Set(['package/dist/index.js', 'package/dist/index.d.ts']),
        () => mitLicense
      )
    ).toThrow('missing LICENSE')
  })
  it('rejects missing declarations even when runtime files exist', () => {
    expect(() =>
      inspectGraphoraArtifact(packed, new Set(['package/dist/index.js']))
    ).toThrow('missing ./dist/index.d.ts')
  })
  it.each(['angular', 'svelte'])(
    'requires the %s README in the tarball',
    (folder) => {
      const binding = {
        ...packed,
        ...packageMetadata(folder),
        name: `@graphspotlight/${folder}`
      }
      expect(() =>
        inspectGraphoraArtifact(binding, files, () => mitLicense)
      ).toThrow('missing README.md')
      expect(() =>
        inspectGraphoraArtifact(
          binding,
          new Set([...files, 'package/README.md']),
          () => mitLicense
        )
      ).not.toThrow()
    }
  )
  it.each(['angular', 'svelte'])(
    'selects only the %s binding and its runtime packages from a full preview',
    (folder) => {
      const readme = readFileSync(`packages/${folder}/README.md`, 'utf8')
      const command = readme.split('```sh')[1]?.split('```')[0] ?? ''
      const patterns =
        command.match(/\.\/graphspotlight-preview\/\S+\.tgz/g) ?? []
      const filename = (name: string) =>
        `./graphspotlight-preview/graphspotlight-${name}-0.1.0-alpha.1.tgz`
      const preview = readdirSync('packages').map(filename)
      const selected = patterns.flatMap((pattern) =>
        preview.filter((file) => posix.matchesGlob(file, pattern))
      )
      expect(selected.sort()).toEqual(
        [folder, 'core', 'engine', 'interactions', 'layouts', 'renderer']
          .map(filename)
          .sort()
      )
    }
  )
  it.each(['angular', 'svelte'])(
    'preserves the %s README commands and source in the API code blocks',
    async (folder) => {
      const readme = readFileSync(`packages/${folder}/README.md`, 'utf8')
      const blocks = [
        ...readme.matchAll(/^```\w+\r?\n([\s\S]*?)^```\r?$/gm)
      ].map((match) => match[1].replaceAll('\r\n', '\n').trimEnd())
      expect(blocks).toHaveLength(2)
      const window = new Window()
      try {
        const template = window.document.createElement('template')
        template.innerHTML = readFileSync(
          `docs/api/reference/modules/_graphspotlight_${folder}.html`,
          'utf8'
        )
        const code = [...template.content.querySelectorAll('pre code')]
        for (const lineBreak of template.content.querySelectorAll(
          'pre code br'
        ))
          lineBreak.replaceWith('\n')
        expect(code.map((item) => item.textContent.trimEnd())).toEqual(blocks)
      } finally {
        await window.happyDOM.close()
      }
    }
  )
  it('rejects workspace-only dependency references and source-alias exports', () => {
    expect(() =>
      inspectGraphoraArtifact(
        { ...packed, dependencies: { '@graphspotlight/core': 'workspace:*' } },
        files
      )
    ).toThrow('unresolved workspace')
    expect(() =>
      inspectGraphoraArtifact(
        {
          ...packed,
          exports: { '.': { import: './src/index.ts', types: packed.types } }
        },
        files
      )
    ).toThrow()
  })
})
