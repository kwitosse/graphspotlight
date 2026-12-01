import ts from 'typescript'

const shapeMatchers = new Set(['toMatchObject', 'toEqual', 'toStrictEqual'])
const unsafe = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never
const isConcrete = (type) => (type.flags & unsafe) === 0

function isFixtureExpect(call, checker) {
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression))
    return false
  const binding = checker
    .getSymbolAtLocation(call.expression)
    ?.declarations?.find(ts.isImportSpecifier)
  return (
    binding &&
    (binding.propertyName ?? binding.name).text === 'expect' &&
    binding.parent.parent.parent.moduleSpecifier.text === 'vitest'
  )
}

function sharedProperty(checker, type, key) {
  const alternatives = type.isUnion() ? type.types : [type]
  const properties = alternatives.map((candidate) =>
    checker.getPropertyOfType(candidate, key)
  )
  const [property] = properties
  return property && properties.every((candidate) => candidate === property)
    ? property
    : undefined
}

function nameOf(node) {
  if (
    ts.isIdentifier(node) ||
    ts.isStringLiteral(node) ||
    ts.isNumericLiteral(node)
  )
    return node.text
}

/** A positive browser assertion is proof only for the named, typed fields it checks. */
export function visitAssertedMembers(checker, call, add) {
  const method = call.expression
  if (
    !ts.isPropertyAccessExpression(method) ||
    !shapeMatchers.has(method.name.text)
  )
    return
  const expect = method.expression
  if (
    !isFixtureExpect(expect, checker) ||
    expect.arguments.length !== 1 ||
    call.arguments.length !== 1
  )
    return
  const [received] = expect.arguments
  const [expected] = call.arguments

  function narrowed(type, object) {
    if (!type.isUnion()) return type
    // Narrow only on a concrete expected string/boolean discriminant. A
    // property that happens to have the same spelling on another branch is
    // insufficient unless the actual compiler symbol is the same.
    const literals = object.properties.filter(
      (field) =>
        ts.isPropertyAssignment(field) &&
        nameOf(field.name) !== undefined &&
        (ts.isStringLiteral(field.initializer) ||
          field.initializer.kind === ts.SyntaxKind.TrueKeyword ||
          field.initializer.kind === ts.SyntaxKind.FalseKeyword)
    )
    const candidates = type.types.filter((candidate) =>
      literals.every((field) => {
        const property = checker.getPropertyOfType(
          candidate,
          nameOf(field.name)
        )
        if (!property) return true
        const declared = checker.getTypeOfSymbolAtLocation(property, received)
        return (
          isConcrete(declared) &&
          checker.isTypeAssignableTo(
            checker.getTypeAtLocation(field.initializer),
            declared
          )
        )
      })
    )
    return candidates.length === 1 ? candidates[0] : type
  }

  function inspect(type, expectedValue) {
    const actual = checker.getNonNullableType(type)
    if (!isConcrete(actual)) return false
    if (ts.isObjectLiteralExpression(expectedValue)) {
      const branch = narrowed(actual, expectedValue)
      let checked = false
      for (const field of expectedValue.properties) {
        if (!ts.isPropertyAssignment(field)) continue
        const name = nameOf(field.name)
        if (!name) continue
        const member = sharedProperty(checker, branch, name)
        if (!member) continue
        const propertyType = checker.getTypeOfSymbolAtLocation(member, received)
        if (inspect(propertyType, field.initializer)) {
          add(member, field.name)
          checked = true
        }
      }
      return checked
    }
    if (ts.isArrayLiteralExpression(expectedValue)) {
      const item = checker.getIndexTypeOfType(actual, ts.IndexKind.Number)
      if (!item) return false
      let checked = false
      for (const entry of expectedValue.elements) {
        if (ts.isSpreadElement(entry) || ts.isOmittedExpression(entry)) continue
        checked = inspect(item, entry) || checked
      }
      return checked
    }
    const expectedType = checker.getTypeAtLocation(expectedValue)
    return (
      isConcrete(expectedType) && checker.isTypeAssignableTo(expectedType, type)
    )
  }

  if (
    ts.isObjectLiteralExpression(expected) ||
    ts.isArrayLiteralExpression(expected)
  )
    inspect(checker.getTypeAtLocation(received), expected)
}
