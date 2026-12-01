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

export function checkedProperty(checker, type, key) {
  const actual = checker.getNonNullableType(type)
  const alternatives = actual.isUnion() ? actual.types : [actual]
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

function isLiteralType(type) {
  return type.isUnion()
    ? type.types.every(isLiteralType)
    : (type.flags &
        (ts.TypeFlags.StringLiteral |
          ts.TypeFlags.NumberLiteral |
          ts.TypeFlags.BooleanLiteral |
          ts.TypeFlags.Null)) !==
        0
}

export function objectContractType(checker, declared, literal) {
  const actual = checker.getNonNullableType(declared)
  if (!actual.isUnion()) return actual

  let candidates = actual.types
  for (const field of literal.properties) {
    if (!ts.isPropertyAssignment(field)) continue
    const name = nameOf(field.name)
    if (name === undefined) continue
    const value = checker.getTypeAtLocation(field.initializer)
    if (!isLiteralType(value)) continue
    const options = candidates.map((candidate) => {
      const property = checker.getPropertyOfType(candidate, name)
      return property && checker.getTypeOfSymbolAtLocation(property, literal)
    })
    if (!options.every((option) => option && isLiteralType(option))) continue
    const matching = candidates.filter((_, index) =>
      checker.isTypeAssignableTo(value, options[index])
    )
    if (matching.length !== 0) candidates = matching
  }
  return candidates.length === 1 ? candidates[0] : actual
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

  function inspect(type, expectedValue) {
    const actual = checker.getNonNullableType(type)
    if (!isConcrete(actual)) return false
    if (ts.isObjectLiteralExpression(expectedValue)) {
      const branch = objectContractType(checker, actual, expectedValue)
      let checked = false
      for (const field of expectedValue.properties) {
        if (!ts.isPropertyAssignment(field)) continue
        const name = nameOf(field.name)
        if (!name) continue
        const member = checkedProperty(checker, branch, name)
        if (!member) continue
        const propertyType = checker.getTypeOfSymbolAtLocation(member, received)
        if (inspect(propertyType, field.initializer)) {
          add(member, field.name, branch)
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
