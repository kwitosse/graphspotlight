import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  workspaceGraph,
  workspaceDataset
} from '../examples/react/explorer/src/workspace-data.js'
import { createDirectedPathHighlight } from '../examples/react/explorer/src/highlighting.js'

test('checked-in facts match the checked-in source manifests and license', () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const sha256 = (value: string) =>
    createHash('sha256').update(value).digest('hex')
  const packageDirs = readdirSync(new URL('../packages/', import.meta.url), {
    withFileTypes: true
  }).filter((item) => item.isDirectory())
  expect(workspaceDataset.packages).toHaveLength(packageDirs.length)
  expect(sha256(read(workspaceDataset.provenance.licensePath))).toBe(
    workspaceDataset.provenance.licenseSha256
  )
  const expected: unknown[] = []
  const names = new Set(workspaceDataset.packages.map((item) => item.name))
  for (const item of workspaceDataset.packages) {
    const text = read(item.manifestPath)
    const manifest = JSON.parse(text)
    expect(sha256(text)).toBe(item.manifestSha256)
    expect(item).toMatchObject({
      name: manifest.name,
      version: manifest.version,
      license: manifest.license,
      description: manifest.description
    })
    for (const section of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies'
    ]) {
      for (const [target, range] of Object.entries(manifest[section] ?? {})) {
        if (names.has(target))
          expected.push({
            source: item.name,
            target,
            section,
            range,
            manifestPath: item.manifestPath
          })
      }
    }
  }
  expect(workspaceDataset.dependencies).toEqual(
    expect.arrayContaining(expected)
  )
  expect(workspaceDataset.dependencies).toHaveLength(expected.length)
})

test('real package edges retain direction and the explorer uses public path analysis', () => {
  const snapshot = createGraphStore(workspaceGraph).snapshot()
  expect(
    snapshot.edges.some(
      (edge) =>
        edge.source === '@graphspotlight/react' &&
        edge.target === '@graphspotlight/engine'
    )
  ).toBe(true)
  expect(
    snapshot.edges.some(
      (edge) =>
        edge.source === '@graphspotlight/engine' &&
        edge.target === '@graphspotlight/core'
    )
  ).toBe(true)
  expect(
    snapshot.edges.filter((edge) => edge.source === '@graphspotlight/core')
  ).toHaveLength(0)
  expect(
    createDirectedPathHighlight(
      snapshot,
      snapshot,
      '@graphspotlight/react',
      '@graphspotlight/core'
    )
  ).toMatchObject({
    status: 'path',
    nodeIds: ['@graphspotlight/react', '@graphspotlight/core']
  })
  expect(
    createDirectedPathHighlight(
      snapshot,
      snapshot,
      '@graphspotlight/core',
      '@graphspotlight/react'
    )
  ).toMatchObject({ status: 'no-path' })
})
