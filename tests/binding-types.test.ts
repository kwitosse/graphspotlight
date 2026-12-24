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
