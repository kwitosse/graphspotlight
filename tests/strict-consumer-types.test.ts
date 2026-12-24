import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const base = ts.readConfigFile(root + 'tsconfig.base.json', ts.sys.readFile)
const { options } = ts.convertCompilerOptionsFromJson(
  base.config.compilerOptions,
  root
)

/** Typecheck one app file against the public package entries. */
function diagnostics(source: string, extra: ts.CompilerOptions = {}): string[] {
  const file = root + 'tests/strict-consumer-app.ts'
  const settings = {
    ...options,
    ...extra,
    noEmit: true,
    declaration: false,
    declarationMap: false,
    types: []
  }
  const host = ts.createCompilerHost(settings)
  const { getSourceFile, fileExists, readFile } = host
  host.fileExists = (name) => name === file || fileExists(name)
  host.readFile = (name) => (name === file ? source : readFile(name))
  host.getSourceFile = (name, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022, true)
      : getSourceFile(name, ...rest)
  const program = ts.createProgram([file], settings, host)
  return program
    .getSemanticDiagnostics(program.getSourceFile(file))
    .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n'))
}

describe('types in strict applications', () => {
  it('accepts every built-in layout with exactOptionalPropertyTypes', () => {
    expect(
      diagnostics(
        `import {
          createConcentricLayout,
          createConstrainedDagLayout,
          createForceLayout,
          type ConcentricLayoutOptions,
          type ConstrainedDagLayoutOptions,
          type GraphLayout
        } from '@graphspotlight/layouts'
        declare const rings: ConcentricLayoutOptions
        declare const stages: ConstrainedDagLayoutOptions
        export const layouts: GraphLayout[] = [
          createForceLayout(),
          createConcentricLayout(rings),
          createConstrainedDagLayout(stages)
        ]`,
        { exactOptionalPropertyTypes: true }
      )
    ).toEqual([])
  }, 60_000)

  it('accepts custom layouts without keys and bounds, and keeps both for readers', () => {
    expect(
      diagnostics(
        `import { createGraphEngine } from '@graphspotlight/engine'
        import {
          createGridLayout,
          createInitialLayout,
          type CustomGraphLayout,
          type GraphLayout
        } from '@graphspotlight/layouts'
        import type { GraphProps } from '@graphspotlight/react'
        interface Service { readonly rank: number }
        const line: CustomGraphLayout<Service> = {
          name: 'line',
          run: async (input) => ({
            positions: input.nodes.map(({ id, data }) => ({
              id,
              position: { x: data?.rank ?? 0, y: 0 }
            }))
          })
        }
        const engine = createGraphEngine<Service>({ layout: line })
        engine.setLayout(createGridLayout())
        engine.startLayout(line)
        engine.applyLayoutResult({ positions: [] })
        export const layouts: GraphProps<Service>['layout'][] = [
          line,
          createGridLayout(),
          { name: 'inline', run: () => ({ positions: [] }) }
        ]
        const strict: GraphLayout = createInitialLayout()
        const { positions, bounds } = await strict.run(engine.snapshot())
        export const key: string = positions[0]!.key
        export const width: number | undefined = bounds?.width
        export const none: boolean = bounds === null
        const run = await engine.runLayout()
        export const applied: string | undefined = run?.result.positions[0]!.key`,
        { exactOptionalPropertyTypes: true }
      )
    ).toEqual([])
  }, 60_000)

  it('renders a spatial scene of typed node data', () => {
    expect(
      diagnostics(
        `import { createGraphStore } from '@graphspotlight/core'
        import {
          createSpatialRenderer,
          createSpatialSceneSource
        } from '@graphspotlight/spatial'
        const store = createGraphStore<{ x: number; y: number; z: number }>()
        const scene = createSpatialSceneSource(store, {
          kind: 'xyz',
          units: 'm',
          coordinates: (node) => node.data
        })
        createSpatialRenderer({ container: document.body, scene })`
      )
    ).toEqual([])
  }, 60_000)
})
