import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it } from 'vitest'

const file = fileURLToPath(
  new URL('../packages/react/view-types.fixture.tsx', import.meta.url)
)
const source = `
import { GraphCompanion, GraphControls, GraphMinimap } from './src/index.js'
import type { GraphRef } from './src/index.js'

declare const view: GraphRef<{ team: string }, { calls: number }> | null
void (<GraphControls view={view} />)
void (<GraphMinimap view={view} />)
void (<GraphCompanion view={view} />)
`

it('accepts a view with typed data in every part outside the graph', () => {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext
  }
  const host = ts.createCompilerHost(options)
  const { getSourceFile, fileExists, readFile } = host
  host.fileExists = (name) => name === file || fileExists(name)
  host.readFile = (name) => (name === file ? source : readFile(name))
  host.getSourceFile = (name, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022, true)
      : getSourceFile(name, ...rest)
  const program = ts.createProgram([file], options, host)
  const messages = program
    .getSemanticDiagnostics(program.getSourceFile(file))
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '))
  expect(messages).toEqual([])
}, 30_000)
