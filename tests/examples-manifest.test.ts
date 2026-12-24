import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'
import chapters from '../examples/gallery/chapters.json'
import { taskByDemo, tasks } from '../scripts/storybook-tasks.mjs'

type ExampleManifest = {
  schemaVersion?: number
  examples: ExampleMetadata[]
}

type ExampleMetadata = {
  id: string
  title: string
  section: string
  dataContext?: { kind: string; description: string }
  apiLinks?: { label: string; path: string }[]
  description?: string
  features: string[]
  path: string
  sourcePath?: string
  previewPath?: string
  buildScript?: string
  qa?: {
    canvas: boolean
    interaction: boolean
  }
}

const allowedSections = new Set(['vanilla', 'react', 'vue', 'performance'])
const allowedFeatures = new Set([
  'spatial-scene',
  'geo-maplibre',
  'saved-views',
  'runtime-diagnostics',
  'batch-mutations',
  'bounded-traversal',
  'bounded-centrality',
  'bounded-viewport',
  'rectangle-navigation',
  'touch-ownership',
  'csv-import',
  'style-rules',
  'runtime-collections',
  'callbacks',
  'canvas-renderer',
  'continuous-simulation',
  'custom-layers',
  'html-overlay',
  'hop-rings',
  'circular-layout',
  'radial-layout',
  'concentric-layout',
  'constrained-dag-layout',
  'tree-layout',
  'subtree-packing',
  'forest-layout',
  'click-selection',
  'clustering',
  'composable-filters',
  'controlled-selection',
  'derived-graph',
  'directed-graph',
  'edge-bundling',
  'semantic-edge-aggregation',
  'collapsed-relationship-types',
  'business-data-builder',
  'dag-layout',
  'expand-collapse',
  'fit-to-view',
  'force-layout',
  'force-accessors',
  'graph-input',
  'graphml-import',
  'graphml-export',
  'diagram-import',
  'gexf-import',
  'gexf-export',
  'json-roundtrip',
  'graph-ref',
  'grid-layout',
  'grouped-edges',
  'hierarchical-layout',
  'hover',
  'image-export',
  'interaction-state',
  'labels',
  'label-placement',
  'lifecycle-events',
  'measured-layout',
  'measured-no-overlap',
  'no-overlap',
  'obstacle-routing',
  'node-dragging',
  'performance-smoke',
  'react-wrapper',
  'vue-wrapper',
  'selection',
  'style-attributes',
  'styled-edges',
  'source-provenance',
  'source-subscriptions',
  'scoped-extensions',
  'synthetic-nodes',
  'theme',
  'viewport-export',
  'visibility-state',
  'virtual-relationships',
  'worker-layout',
  'weighted-edges'
])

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
  const manifestSchema = readJson<Record<string, unknown>>(
    resolve(workspaceRoot, 'examples/manifest.schema.json')
  )

  it('declares the supported manifest schema version', () => {
    expect(manifest.schemaVersion).toBe(1)
    expect(manifestSchema).toMatchObject({
      title: 'Graphora Examples Manifest',
      properties: {
        schemaVersion: {
          const: 1
        }
      }
    })
  })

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
      expect(allowedSections.has(example.section)).toBe(true)
      expect(example.description?.length ?? 0).toBeGreaterThan(0)
      expect(example.features.length).toBeGreaterThan(0)
      expect(new Set(example.features).size).toBe(example.features.length)
      expect(example.previewPath?.length ?? 0).toBeGreaterThan(0)
      expect(example.buildScript?.startsWith('examples:build:')).toBe(true)
      expect(example.qa).toMatchObject({
        canvas: expect.any(Boolean),
        interaction: expect.any(Boolean)
      })
      expect(existsSync(resolve(workspaceRoot, example.path))).toBe(true)

      for (const feature of example.features) {
        expect(feature).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
        expect(
          allowedFeatures.has(feature),
          `Unknown example feature: ${feature}`
        ).toBe(true)
      }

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
        dataContext: example.dataContext,
        apiLinks: example.apiLinks,
        buildScript: example.buildScript
      })
    }
  })

  it('lists every example once and shares its categories with Storybook', () => {
    const listed = chapters.flatMap(({ examples }) => examples)
    expect([...listed].sort()).toEqual(
      manifest.examples.map(({ id }) => id).sort()
    )
    expect(tasks.map(({ id, name }) => ({ id, name }))).toEqual(
      chapters.map(({ id, label }) => ({ id, name: label }))
    )
    for (const { id, examples } of chapters)
      for (const example of examples)
        expect(taskByDemo.get(example)?.id, example).toBe(id)

    const groups = new Set([
      ...chapters.map(({ label }) => label),
      'API reference'
    ])
    const stories = resolve(workspaceRoot, 'apps/storybook/src')
    for (const file of readdirSync(stories)) {
      if (!file.endsWith('.stories.tsx')) continue
      const title = /\btitle: '([^']+)'/.exec(
        readFileSync(resolve(stories, file), 'utf8')
      )?.[1]
      expect(groups, file).toContain(title?.split('/')[0])
    }
  })
})
