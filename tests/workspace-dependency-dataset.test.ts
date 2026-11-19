import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { createGraphStore } from '@graphora/core'
import {
  workspaceGraph,
  workspaceDataset
} from '../examples/react/explorer/src/workspace-data.js'
import { createDirectedPathHighlight } from '../examples/react/explorer/src/highlighting.js'

test('checked-in facts match the immutable source manifests and license', () => {
  const { revision } = workspaceDataset.provenance
  try {
    execFileSync('git', ['cat-file', '-e', `${revision}^{commit}`], {
      stdio: 'ignore'
    })
  } catch (cause) {
    throw new Error(
      `The workspace dependency dataset needs Git commit ${revision}. ` +
        `For a shallow clone, run: git fetch --depth=1 origin ${revision}`,
      { cause }
    )
  }
  const read = (path: string) =>
    execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' })
  const sha256 = (value: string) =>
    createHash('sha256').update(value).digest('hex')
  expect(workspaceDataset.packages).toHaveLength(14)
  expect(workspaceDataset.dependencies).toHaveLength(28)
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
        edge.source === '@graphora/react' && edge.target === '@graphora/engine'
    )
  ).toBe(true)
  expect(
    snapshot.edges.some(
      (edge) =>
        edge.source === '@graphora/engine' && edge.target === '@graphora/core'
    )
  ).toBe(true)
  expect(
    snapshot.edges.filter((edge) => edge.source === '@graphora/core')
  ).toHaveLength(0)
  expect(
    createDirectedPathHighlight(
      snapshot,
      snapshot,
      '@graphora/react',
      '@graphora/core'
    )
  ).toMatchObject({
    status: 'path',
    nodeIds: ['@graphora/react', '@graphora/core']
  })
  expect(
    createDirectedPathHighlight(
      snapshot,
      snapshot,
      '@graphora/core',
      '@graphora/react'
    )
  ).toMatchObject({ status: 'no-path' })
})
