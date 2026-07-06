import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

type ExampleManifest = {
  examples: ExampleMetadata[]
}

type ExampleMetadata = {
  id: string
  title: string
  section: string
  description?: string
  features: string[]
  path: string
  sourcePath?: string
  previewPath?: string
  buildScript?: string
}

const testDirectory = dirname(fileURLToPath(import.meta.url))
const workspaceRoot = resolve(testDirectory, '..')

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

describe('examples manifest', () => {
  const manifest = readJson<ExampleManifest>(
    resolve(workspaceRoot, 'examples/manifest.json')
  )
  const vanillaManifest = readJson<ExampleManifest>(
    resolve(workspaceRoot, 'examples/vanilla/manifest.json')
  )

  it('describes every current vanilla example from the top-level manifest', () => {
    const topLevelVanillaIds = manifest.examples
      .filter((example) => example.section === 'vanilla')
      .map((example) => example.id)
    const vanillaIds = vanillaManifest.examples.map((example) => example.id)

    expect(topLevelVanillaIds).toEqual(vanillaIds)
  })

  it('points every manifest entry at real example folders and source files', () => {
    for (const example of manifest.examples) {
      expect(example.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(example.title.length).toBeGreaterThan(0)
      expect(example.section.length).toBeGreaterThan(0)
      expect(example.description?.length ?? 0).toBeGreaterThan(0)
      expect(example.features.length).toBeGreaterThan(0)
      expect(example.previewPath?.length ?? 0).toBeGreaterThan(0)
      expect(example.buildScript?.startsWith('examples:build:')).toBe(true)
      expect(existsSync(resolve(workspaceRoot, example.path))).toBe(true)

      if (example.sourcePath) {
        expect(existsSync(resolve(workspaceRoot, example.sourcePath))).toBe(
          true
        )
      }
    }
  })

  it('keeps vanilla metadata aligned with the top-level manifest', () => {
    const vanillaById = new Map(
      vanillaManifest.examples.map((example) => [example.id, example])
    )

    for (const example of manifest.examples.filter(
      (entry) => entry.section === 'vanilla'
    )) {
      expect(vanillaById.get(example.id)).toMatchObject({
        title: example.title,
        section: example.section,
        description: example.description,
        features: example.features,
        path: example.path,
        sourcePath: example.sourcePath,
        previewPath: example.previewPath,
        buildScript: example.buildScript
      })
    }
  })
})
