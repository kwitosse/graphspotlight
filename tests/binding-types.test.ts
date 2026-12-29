import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 60_000 })

const root = fileURLToPath(new URL('..', import.meta.url))

/** Compiles code of an app against the sources of the packages. */
function check(source: string): string[] {
  const file = path.join(root, 'tests/binding-types-consumer.ts')
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    types: [],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    experimentalDecorators: true,
    paths: {
      '@graphspotlight/engine/internal': [
        `${root}packages/engine/src/internal`
      ],
      '@graphspotlight/interactions/internal': [
        `${root}packages/interactions/src/internal`
      ],
      '@graphspotlight/renderer/internal': [
        `${root}packages/renderer/src/internal`
      ],
      '@graphspotlight/layouts/internal': [
        `${root}packages/layouts/src/internal`
      ],
      '@graphspotlight/layouts/runtime': [
        `${root}packages/layouts/src/runtime`
      ],
      '@graphspotlight/*': [`${root}packages/*/src`]
    }
  }
  const host = ts.createCompilerHost(options)
  const { fileExists, getSourceFile } = host
  host.fileExists = (name) => name === file || fileExists(name)
  host.getSourceFile = (name, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, ...rest)
      : getSourceFile(name, ...rest)
  const program = ts.createProgram([file], options, host)
  return ts
    .getPreEmitDiagnostics(program, program.getSourceFile(file))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '))
}

it('accepts values that an app typed with its own records', () => {
  expect(
    check(`
import { computed, ref } from 'vue'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngine, GraphStyleRules, GraphViewFilter } from '@graphspotlight/engine'
import type { GraphComponent } from '@graphspotlight/angular'
import type { GraphProps } from '@graphspotlight/svelte'
import { GraphControls, useGraphSelector, type GraphExpose } from '@graphspotlight/vue'

interface Service { readonly down: boolean }
declare const graph: RawGraph<Service>
declare const styleRules: GraphStyleRules<Service>
declare const viewFilters: readonly GraphViewFilter<Service>[]
const keep = (engine: GraphEngine<Service>) => void engine

export const svelte: GraphProps = { graph, styleRules, viewFilters, onready: keep }
declare const angular: GraphComponent
export const inputs: [
  ReturnType<typeof angular.graph>,
  ReturnType<typeof angular.styleRules>,
  ReturnType<typeof angular.viewFilters>
] = [graph, styleRules, viewFilters]
angular.ready.subscribe(keep)

const view = ref<GraphExpose | null>(null)
export const controls: InstanceType<typeof GraphControls>['$props'] = { view: view.value }
useGraphSelector(computed(() => view.value?.engine), (snapshot) => snapshot?.nodes.length)
`)
  ).toEqual([])
})

it('accepts readonly graph data in every entry that loads a graph', () => {
  expect(
    check(`
import { createGraphStore } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import type { GraphComponent } from '@graphspotlight/angular'
import type { GraphProps as ReactProps } from '@graphspotlight/react'
import type { GraphProps as SvelteProps } from '@graphspotlight/svelte'
import type { Graph } from '@graphspotlight/vue'

const graph = {
  nodes: [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b' }],
  edges: [{ source: 'a', target: 'b', attributes: { tags: ['x'] } }]
} as const

createGraphStore(graph).loadGraph(graph)
createGraphEngine({ graph }).loadGraph(graph)
export const react: Pick<ReactProps, 'graph'> = { graph }
export const svelte: Pick<SvelteProps, 'graph'> = { graph }
export const vue: Pick<InstanceType<typeof Graph>['$props'], 'graph'> = { graph }
declare const angular: GraphComponent
export const input: ReturnType<typeof angular.graph> = graph
`)
  ).toEqual([])
})

it('publishes declarations that pass the strictest compiler options', () => {
  const names = [
    'core',
    'engine',
    'renderer',
    'layouts',
    'interactions',
    'event-timeline',
    'layer-minimap',
    'react',
    'vue'
  ]
  const program = ts.createProgram(
    names.map((name) => path.join(root, 'packages', name, 'dist/index.d.ts')),
    {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ['lib.es2022.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
      types: [],
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: false,
      noEmit: true
    }
  )
  const own = path.join(root, 'packages')
  expect(
    ts
      .getPreEmitDiagnostics(program)
      .filter(({ file }) => file?.fileName.startsWith(own))
      .map(
        ({ file, messageText }) =>
          `${path.relative(root, file!.fileName)}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`
      )
  ).toEqual([])
})

it('explains every prop and ref method of the React graph', () => {
  const missing: string[] = []
  for (const name of ['index', 'structure']) {
    const file = path.join(root, `packages/react/src/${name}.ts`)
    const source = ts.createSourceFile(
      file,
      ts.sys.readFile(file)!,
      ts.ScriptTarget.Latest,
      true
    )
    for (const node of source.statements)
      if (
        ts.isInterfaceDeclaration(node) &&
        ['GraphProps', 'GraphRef', 'GraphStructureProps'].includes(
          node.name.text
        )
      )
        for (const member of node.members)
          if (ts.getJSDocCommentsAndTags(member).length === 0)
            missing.push(`${node.name.text}.${member.name!.getText()}`)
  }
  expect(missing).toEqual([])
})
