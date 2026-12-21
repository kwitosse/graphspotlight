import { resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { Converter, ReflectionKind } from 'typedoc'
import ts from 'typescript'

const source = fileURLToPath(
  new URL('../packages/core/src/neighbor-loader.ts', import.meta.url)
)

/** Preserve the authored order, not TypeScript's allocation-dependent union order. */
export function restoreNeighborLoadStateOrder(context, reflection) {
  if (
    !reflection.kindOf(ReflectionKind.Property) ||
    reflection.name !== 'status' ||
    reflection.parent?.name !== 'NeighborLoadState' ||
    reflection.type?.type !== 'union'
  )
    return

  const declarations = context.getSymbolFromReflection(reflection)?.declarations
  if (declarations?.length !== 1) return
  const [declaration] = declarations
  if (
    resolve(declaration.getSourceFile().fileName) !== source ||
    !ts.isPropertySignature(declaration) ||
    !declaration.type ||
    !ts.isUnionTypeNode(declaration.type)
  )
    return

  const literals = declaration.type.types
  const types = reflection.type.types
  if (
    !literals.every(
      (node) => ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)
    ) ||
    !types.every(
      (type) => type.type === 'literal' && typeof type.value === 'string'
    )
  )
    return

  const order = literals.map((node) => node.literal.text)
  const byValue = new Map(types.map((type) => [type.value, type]))
  // Only reorder an exact, unique set of members. Never hide a type change.
  if (
    order.length !== types.length ||
    new Set(order).size !== order.length ||
    byValue.size !== types.length ||
    !order.every((value) => byValue.has(value))
  )
    return

  reflection.type.types = order.map((value) => byValue.get(value))
}

export function load(app) {
  app.converter.on(
    Converter.EVENT_CREATE_DECLARATION,
    restoreNeighborLoadStateOrder
  )
}
