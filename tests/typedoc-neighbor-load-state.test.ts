import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LiteralType, ReflectionKind, UnionType } from 'typedoc'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { restoreNeighborLoadStateOrder } from '../scripts/typedoc-neighbor-load-state.mjs'

const source = fileURLToPath(
  new URL('../packages/core/src/neighbor-loader.ts', import.meta.url)
)

function fixture({
  declaration = '"loading" | "success" | "error" | "cancelled"',
  converted = ['error', 'loading', 'success', 'cancelled'],
  file = source,
  parent = 'NeighborLoadState',
  name = 'status'
} = {}) {
  const parsed = ts.createSourceFile(
    file,
    `interface ${parent} { readonly ${name}: ${declaration} }`,
    ts.ScriptTarget.Latest,
    true
  )
  const member = (parsed.statements[0] as ts.InterfaceDeclaration).members[0]
  const context = {
    getSymbolFromReflection: () => ({ declarations: [member] })
  }
  const original = converted.map((value) => new LiteralType(value))
  const reflection = {
    kindOf: (kind: ReflectionKind) => kind === ReflectionKind.Property,
    name,
    parent: { name: parent },
    type: new UnionType(original)
  }
  restoreNeighborLoadStateOrder(context, reflection)
  return { original, types: reflection.type.types }
}

describe('NeighborLoadState TypeDoc union rendering', () => {
  it('reproduces TypeScript literal allocation order and renders both identically', () => {
    function compilerOrder(warmError: boolean) {
      const options: ts.CompilerOptions = { noLib: true, types: [] }
      const host = ts.createCompilerHost(options)
      const parsed = ts.createSourceFile(
        source,
        'type Earlier = "error"; interface NeighborLoadState { readonly status: "loading" | "success" | "error" | "cancelled" }',
        ts.ScriptTarget.Latest,
        true
      )
      const read = host.getSourceFile.bind(host)
      host.getSourceFile = (name, ...args) =>
        resolve(name) === source ? parsed : read(name, ...args)
      const checker = ts.createProgram([source], options, host).getTypeChecker()
      const earlier = parsed.statements[0] as ts.TypeAliasDeclaration
      const state = parsed.statements[1] as ts.InterfaceDeclaration
      const member = state.members[0] as ts.PropertySignature
      if (warmError) checker.getTypeAtLocation(earlier.type)
      const union = checker.getTypeAtLocation(member.type!) as ts.UnionType
      return union.types.map((type) => (type as ts.StringLiteralType).value)
    }

    const cold = compilerOrder(false)
    const warm = compilerOrder(true)
    expect(cold).toEqual(['loading', 'success', 'error', 'cancelled'])
    expect(warm).toEqual(['error', 'loading', 'success', 'cancelled'])
    expect(fixture({ converted: warm }).types).toEqual(
      fixture({ converted: cold }).types
    )
  })

  it('preserves the declaration order despite a different compiler order', () => {
    const { original, types } = fixture()
    expect(types).toEqual([original[1], original[2], original[0], original[3]])
    expect(types[0]).toBe(original[1])
  })

  it('preserves newly authored values and order instead of pinning old text', () => {
    const { types } = fixture({
      declaration: '"queued" | "error" | "loading"',
      converted: ['loading', 'queued', 'error']
    })
    expect(types).toEqual(
      ['queued', 'error', 'loading'].map((value) => new LiteralType(value))
    )
  })

  it.each([
    { file: '/another/neighbor-loader.ts' },
    { name: 'phase' },
    { parent: 'OtherState' },
    { declaration: '"loading" | "success" | "error" | number' },
    { declaration: '"loading" | "success" | "error" | "queued"' },
    { converted: ['error', 'loading', 'success'] },
    { converted: ['error', 'loading', 'success', 'error'] }
  ])(
    'does not rewrite unmatched members or other properties (%o)',
    (options) => {
      const { original, types } = fixture(options)
      expect(types).toBe(original)
    }
  )
})
