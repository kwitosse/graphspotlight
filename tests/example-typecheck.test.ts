import { expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { runExampleCliProjects } from '../scripts/typecheck-examples-cli.mjs'
import ts from 'typescript'

// Each parity case may start several native TypeScript processes in sequence.
vi.setConfig({ testTimeout: 30_000 })

const compiler = createRequire(import.meta.url).resolve('typescript/lib/tsc.js')
async function nativePool(configs: string[]) {
  let output = ''
  const report = await runExampleCliProjects(configs, {
    writeStdout: (bytes: Buffer) => {
      output += String(bytes)
    }
  })
  return {
    report,
    codes: [...output.matchAll(/error TS(\d+):/g)]
      .map((match) => Number(match[1]))
      .sort()
  }
}
function legacy(config: string) {
  let output: string
  let passed = true
  try {
    output = execFileSync(
      process.execPath,
      [compiler, '-p', config, '--pretty', 'false'],
      { encoding: 'utf8', timeout: 15000 }
    )
  } catch (error) {
    passed = false
    output = String((error as { stdout?: string }).stdout ?? error)
  }
  return {
    passed,
    codes: [...output.matchAll(/error TS(\d+):/g)]
      .map((match) => Number(match[1]))
      .sort(),
    output
  }
}
async function fixture(
  use: (files: {
    root: string
    provider: string
    victim: string
    source: string
    writeVictim: (body: string) => Promise<void>
  }) => Promise<void>
) {
  const root = await mkdtemp(path.join(tmpdir(), 'graphora-example-types-'))
  try {
    await mkdir(path.join(root, 'shared'))
    await writeFile(
      path.join(root, 'shared/globals.d.ts'),
      'interface Window {}\ndeclare const window: Window;\ndeclare namespace JSX { interface IntrinsicElements { panel: { name: string } } }\n'
    )
    await writeFile(
      path.join(root, 'shared/model.ts'),
      'export interface Model { count: number }\n'
    )
    await writeFile(
      path.join(root, 'provider.ts'),
      'export {}; declare global { interface Window { __OTHER_EXAMPLE__?: { mounts: number } } }\n'
    )
    const source = path.join(root, 'victim.tsx')
    const writeVictim = (body: string) =>
      writeFile(
        source,
        "import type { Model } from '@fixture/model'; const model: Model = { count: 1 }; export { model };\n" +
          body
      )
    await writeVictim('export const element = <panel name="valid" />;\n')
    const options = {
      noEmit: true,
      declaration: true,
      strict: true,
      skipLibCheck: false,
      types: [],
      lib: ['ES2022'],
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      jsx: 'preserve',
      baseUrl: root,
      paths: { '@fixture/*': ['shared/*'] }
    }
    const provider = path.join(root, 'provider.json'),
      victim = path.join(root, 'victim.json')
    for (const [config, file] of [
      [provider, 'provider.ts'],
      [victim, 'victim.tsx']
    ])
      await writeFile(
        config,
        JSON.stringify({
          compilerOptions: options,
          files: ['shared/globals.d.ts', file]
        })
      )
    await use({ root, provider, victim, source, writeVictim })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

it('preserves every original project and admits the additional example projects', async () => {
  const projects = JSON.parse(
    await readFile(
      new URL('../scripts/example-typecheck-projects.json', import.meta.url),
      'utf8'
    )
  ) as string[]
  expect(projects).toHaveLength(79)
  expect(new Set(projects).size).toBe(79)
  expect(projects[0]).toBe('examples/react/explorer/tsconfig.json')
  const baseline = JSON.parse(
    await readFile(
      new URL(
        './fixtures/standalone/original-example-projects.json',
        import.meta.url
      ),
      'utf8'
    )
  ) as string[]
  expect(projects.slice(0, 26)).toEqual(baseline)
  expect(projects.slice(26)).toEqual([
    'examples/vanilla/layout-updates/tsconfig.json',
    'examples/react/layout-updates/tsconfig.json',
    'examples/geo-maplibre/tsconfig.json',
    'examples/vanilla/local-groups/tsconfig.json',
    'examples/react/local-groups/tsconfig.json',
    'examples/vanilla/layout-lab/tsconfig.json',
    'examples/vanilla/saved-queries/tsconfig.json',
    'examples/react/saved-queries/tsconfig.json',
    'examples/react/knowledge-graph/tsconfig.json',
    'examples/playground/tsconfig.json',
    'examples/templates/tsconfig.json',
    'examples/vanilla/visual-recipes/tsconfig.json',
    'examples/vanilla/documentation-references/tsconfig.json',
    'examples/vanilla/integration-inspector/tsconfig.json',
    'examples/gallery/tsconfig.json',
    'examples/vanilla/quick-start/tsconfig.json',
    'examples/react/quick-start/tsconfig.json',
    'examples/react/service-map/tsconfig.json',
    'examples/react/npm-explorer/tsconfig.json',
    'examples/react/repo-map/tsconfig.json',
    'examples/react/graphify-viewer/tsconfig.json',
    'examples/react/agent-replay/tsconfig.json',
    'examples/react/npm-time-machine/tsconfig.json',
    'examples/react/fraud-investigation/tsconfig.json',
    'examples/react/dbt-lineage/tsconfig.json',
    'examples/vanilla/network-topology/tsconfig.json',
    'examples/vanilla/waterpipe/tsconfig.json',
    'examples/vanilla/what-if/tsconfig.json',
    'examples/vanilla/group-scope/tsconfig.json',
    'examples/react/group-scope/tsconfig.json',
    'examples/vanilla/team-lanes/tsconfig.json',
    'examples/vanilla/investigation-story/tsconfig.json',
    'examples/vanilla/temporal-infrastructure/tsconfig.json',
    'examples/vue/basic/tsconfig.json',
    'examples/svelte/basic/tsconfig.json',
    'examples/angular/basic/tsconfig.json',
    'examples/vue/building-blocks/tsconfig.json',
    'examples/svelte/building-blocks/tsconfig.json',
    'examples/angular/building-blocks/tsconfig.json',
    'examples/vue/node-cards/tsconfig.json',
    'examples/svelte/node-cards/tsconfig.json',
    'examples/angular/node-cards/tsconfig.json',
    'examples/performance/renderer-comparison/tsconfig.json',
    'examples/performance/layout-comparison/tsconfig.json',
    'examples/performance/neighborhood-view/tsconfig.json',
    'examples/react/minimap-appearance/tsconfig.json',
    'examples/vanilla/hop-rings/tsconfig.json',
    'examples/vanilla/subtree-packing/tsconfig.json',
    'examples/vanilla/centrality-comparison/tsconfig.json',
    'examples/performance/live-updates/tsconfig.json',
    'blog/demos/tsconfig.json',
    'apps/vscode/tsconfig.json',
    'benchmarks/sota/tsconfig.json'
  ])
  for (const config of projects) {
    const parsed = ts.getParsedCommandLineOfConfigFile(
      config,
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
          throw new Error(String(diagnostic.messageText))
        }
      }
    )!
    expect(parsed.errors).toEqual([])
    expect(parsed.options.noEmit).toBe(true)
    expect(parsed.options.skipLibCheck).toBe(true) // The existing inherited value, unchanged.
  }
})
it('keeps global augmentation isolated in both project orders, matching fresh tsc', async () => {
  await fixture(async ({ provider, victim, writeVictim }) => {
    await writeVictim('window.__OTHER_EXAMPLE__?.mounts;\n')
    const before = legacy(victim)
    expect(before.passed).toBe(false)
    expect(before.codes).toEqual([2339])
    expect(legacy(provider).passed).toBe(true)
    for (const configs of [
      [provider, victim],
      [victim, provider]
    ]) {
      const after = await nativePool(configs)
      expect(after.report.passed).toBe(false)
      expect(after.codes).toEqual(before.codes)
    }
  })
})
it('retains positive JSX/alias coverage with original native config arguments', async () => {
  await fixture(async ({ provider, victim }) => {
    expect(legacy(provider).passed).toBe(true)
    expect(legacy(victim).passed).toBe(true)
    for (const configs of [
      [provider, victim],
      [victim, provider]
    ]) {
      const result = await nativePool(configs)
      expect(result.report.passed).toBe(true)
      expect(result.codes).toEqual([])
      expect(
        result.report.projects.map(
          (project: { args: string[] }) => project.args
        )
      ).toEqual(configs.map((config) => ['-p', config]))
    }
  })
})
it.each([
  ['JSX field', 'export const element = <panel name={123} />;\n', 2322],
  ['alias field', 'export const broken: Model = { count: "wrong" };\n', 2322],
  ['syntax', 'export const = ;\n', 1134]
] as const)(
  'catches a real %s error with the legacy diagnostic code',
  async (_name, body, code) => {
    await fixture(async ({ victim, writeVictim }) => {
      await writeVictim(body)
      const before = legacy(victim),
        after = await nativePool([victim])
      expect(before.passed).toBe(false)
      expect(after.report.passed).toBe(false)
      expect(before.codes).toContain(code)
      expect(after.codes).toEqual(before.codes)
    })
  }
)
it('keeps differing JSX/NodeNext options isolated after another project was checked', async () => {
  await fixture(async ({ root, provider, victim }) => {
    const config = JSON.parse(await readFile(victim, 'utf8'))
    delete config.compilerOptions.jsx
    config.compilerOptions.module = 'NodeNext'
    config.compilerOptions.moduleResolution = 'NodeNext'
    const other = path.join(root, 'without-jsx.json')
    await writeFile(other, JSON.stringify(config))
    const before = legacy(other)
    expect(before.codes).toContain(17004)
    for (const configs of [
      [provider, other],
      [other, provider]
    ]) {
      const after = await nativePool(configs)
      expect(after.report.passed).toBe(false)
      expect(after.codes).toEqual(before.codes)
    }
  })
})
it('preserves config diagnostics together with source diagnostics', async () => {
  await fixture(async ({ victim, writeVictim }) => {
    const config = JSON.parse(await readFile(victim, 'utf8'))
    config.compilerOptions.unknownBuildFlag = true
    await writeFile(victim, JSON.stringify(config))
    await writeVictim('export const element = <panel name={123} />;\n')
    const before = legacy(victim),
      after = await nativePool([victim])
    expect(before.codes).toContain(5023)
    expect(after.report.passed).toBe(false)
    expect(after.codes).toEqual(before.codes)
  })
})
