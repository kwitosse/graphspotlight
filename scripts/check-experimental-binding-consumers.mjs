import { execFileSync } from 'node:child_process'
import {
  copyFile,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifest = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8')
)
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, stdio: 'inherit' })

const consumer = await mkdtemp(path.join(tmpdir(), 'graphspotlight-bindings-'))
try {
  run('pnpm', ['clean'])
  run('pnpm', ['build'])
  for (const name of [
    'analytics',
    'core',
    'engine',
    'renderer',
    'layouts',
    'interactions',
    'event-timeline',
    'layer-minimap',
    'angular',
    'svelte'
  ])
    run(
      'pnpm',
      ['pack', '--pack-destination', consumer],
      path.join(root, 'packages', name)
    )

  const overrides = Object.fromEntries(
    (await readdir(consumer))
      .filter((file) => file.endsWith('.tgz'))
      .map((file) => {
        const packed = JSON.parse(
          execFileSync(
            'tar',
            ['-xOf', path.join(consumer, file), 'package/package.json'],
            { encoding: 'utf8' }
          )
        )
        return [packed.name, 'file:./' + file]
      })
  )
  const peers = [
    '@angular/core',
    '@angular/compiler',
    'rxjs',
    'svelte',
    'typescript'
  ]
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      packageManager: manifest.packageManager,
      dependencies: {
        ...overrides,
        ...Object.fromEntries(
          peers.map((name) => [name, manifest.devDependencies[name]])
        )
      }
    })
  )
  await writeFile(
    path.join(consumer, 'pnpm-workspace.yaml'),
    JSON.stringify({
      packages: ['.'],
      overrides
    })
  )
  run('pnpm', ['install', '--ignore-scripts', '--prefer-offline'], consumer)

  await writeFile(
    path.join(consumer, 'consumer.ts'),
    `import type { Component } from 'svelte'
import { Graph, GraphControls, type GraphControlsProps, type GraphProps } from '@graphspotlight/svelte'
import { GraphComponent, GraphMinimapComponent } from '@graphspotlight/angular'
import type { RawGraph, RawGraphInput } from '@graphspotlight/core'

const graph = { nodes: [{ id: 'api' }], edges: [] } satisfies RawGraph
const view: Component<GraphProps> = Graph
const controls: Component<GraphControlsProps> = GraphControls
const input: GraphProps = { groups: [{ id: 'all', nodeIds: ['api'] }], graph, onselectionChange: (state) => state.selectedNodeIds }
function angular(component: GraphComponent) {
const current: RawGraphInput = component.graph()
component.selectionChange.subscribe((state) => console.log(state.selectedNodeIds))
return current
}
void [view, controls, input, angular, GraphMinimapComponent]
`
  )
  run(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--strict',
      '--noEmit',
      '--skipLibCheck',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      'consumer.ts'
    ],
    consumer
  )
  await writeFile(
    path.join(consumer, 'angular.mjs'),
    `import '@angular/compiler'
import assert from 'node:assert/strict'
import { reflectComponentType } from '@angular/core'
import { GraphComponent } from '@graphspotlight/angular'
const metadata = reflectComponentType(GraphComponent)
assert.equal(metadata.selector, 'graphspotlight-graph')
assert.equal(metadata.isStandalone, true)
assert.ok(metadata.inputs.some((input) => input.templateName === 'graph' && input.isSignal))
assert.ok(metadata.outputs.some((output) => output.templateName === 'selectionChange'))
`
  )
  run(process.execPath, ['angular.mjs'], consumer)
  await copyFile(
    path.join(root, 'scripts/framework-artifact-fixtures/svelte-loader.mjs'),
    path.join(consumer, 'svelte-loader.mjs')
  )
  await writeFile(
    path.join(consumer, 'svelte.mjs'),
    `import assert from 'node:assert/strict'
import { register } from 'node:module'
import { render } from 'svelte/server'
register('./svelte-loader.mjs', import.meta.url)
const { Graph, GraphControls, GraphMinimap } = await import('@graphspotlight/svelte')
const { body } = render(Graph, {
  props: { graph: { nodes: [], edges: [] }, ariaLabel: 'Installed graph' }
})
assert.match(body, /aria-label="Installed graph"/)
for (const part of [GraphControls, GraphMinimap])
  assert.match(render(part).body, /position:absolute/)
`
  )
  run(process.execPath, ['svelte.mjs'], consumer)
} finally {
  await rm(consumer, { recursive: true, force: true })
}
process.stdout.write(
  'Packed Angular and Svelte consumers resolved their own installed declarations.\n'
)
