import { readFile } from 'node:fs/promises'
import { defineLoader } from 'vitepress'

export type ExampleSection = 'vanilla' | 'react' | 'vue' | 'performance'

export type ExampleCatalogEntry = {
  id: string
  title: string
  section: ExampleSection
  description: string
  features: string[]
  demoHref: string
  sourceHref: string
  guideHref: string
}

export type ExampleCatalogData = Record<ExampleSection, ExampleCatalogEntry[]>

type ExampleManifest = {
  examples: Array<{
    id: string
    title: string
    section: ExampleSection
    description: string
    features: string[]
    sourcePath: string
    previewPath: string
    guidePath?: string
  }>
}

declare const data: ExampleCatalogData
export { data }

export function parseExampleManifest(source: string): ExampleCatalogData {
  const manifest = JSON.parse(source) as ExampleManifest
  const catalog: ExampleCatalogData = {
    vanilla: [],
    react: [],
    vue: [],
    performance: []
  }

  for (const example of manifest.examples) {
    if (!(example.section in catalog)) {
      throw new Error(`Unknown example section: ${String(example.section)}`)
    }
    if (!example.sourcePath.startsWith('examples/')) {
      throw new Error(`Unsafe example source path: ${example.sourcePath}`)
    }

    const demoHref = new URL(
      example.previewPath,
      'https://graphora.invalid/gallery/'
    ).pathname

    catalog[example.section].push({
      id: example.id,
      title: example.title,
      section: example.section,
      description: example.description,
      features: example.features,
      demoHref,
      guideHref: example.guidePath ?? '/docs/examples/',
      sourceHref: `/source/${example.sourcePath}.html`
    })
  }

  return catalog
}

export default defineLoader({
  watch: ['../../examples/manifest.json'],
  async load(watchedFiles): Promise<ExampleCatalogData> {
    if (watchedFiles.length !== 1) {
      throw new Error('Expected exactly one examples manifest.')
    }
    return parseExampleManifest(await readFile(watchedFiles[0], 'utf8'))
  }
})
