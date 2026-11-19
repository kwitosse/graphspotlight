import { defineConfig, type ReporterDescription } from '@playwright/test'
import base from './playwright.config'

// Reuse existing assertions: the default release configuration still runs all
// tests; only post-activation verification selects these publication journeys.
export const deploymentSmokeCases = [
  {
    file: 'site-navigation.spec.ts',
    title: 'root opens the gallery and API documentation is navigable'
  },
  ...[
    'explorer guide leads to an inspectable dependency',
    'search finds troubleshooting content and opens the result',
    'mobile docs navigation stays usable without page overflow'
  ].map((title) => ({ file: 'documentation.spec.ts', title })),
  {
    file: 'vanilla-examples.spec.ts',
    title: 'interaction example supports selecting and dragging a node'
  },
  ...['vanilla', 'react'].flatMap((flavor) =>
    [1440, 390, 320].map((width) => ({
      file: 'first-graph-preview.spec.ts',
      title: `${flavor} first-graph preview exposes its controls and full Canvas at ${String(width)}px`
    }))
  )
]

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const reporters: ReporterDescription[] = Array.isArray(base.reporter)
  ? base.reporter
  : [[base.reporter ?? 'list']]

export default defineConfig({
  ...base,
  testMatch: [...new Set(deploymentSmokeCases.map(({ file }) => `**/${file}`))],
  grep: new RegExp(
    `(?:${deploymentSmokeCases.map(({ title }) => escape(title)).join('|')})$`
  ),
  workers: 2,
  reporter: [...reporters, ['./scripts/deployment-smoke-reporter.ts']],
  globalTimeout: 180_000
})
