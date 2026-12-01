import assert from 'node:assert/strict'
import ts from 'typescript'

export const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
export const exportName = (id) =>
  id
    .split('-')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('')

export function readCases(filename, text, publicEntries) {
  const source = ts.createSourceFile(
    filename,
    text,
    ts.ScriptTarget.Latest,
    true
  )
  const imports = source.statements.filter(ts.isImportDeclaration)
  const vitest = imports.find(
    ({ moduleSpecifier }) => moduleSpecifier.text === 'vitest'
  )
  assert.ok(vitest, filename + ': expected a Vitest fixture')
  assert.ok(
    ts.isNamedImports(vitest.importClause?.namedBindings),
    filename + ': invalid Vitest import'
  )
  const bindings = vitest.importClause.namedBindings.elements.map(
    ({ name, propertyName }) => {
      assert.ok(
        !propertyName &&
          ['describe', 'expect', 'it', 'test', 'vi'].includes(name.text),
        filename + ': unsupported Vitest binding'
      )
      return name.text
    }
  )
  const apis = imports
    .map(({ moduleSpecifier }) => moduleSpecifier.text)
    .filter((name) => name !== 'vitest' && name !== 'graphology')
  assert.ok(apis.length, filename + ': no SDK imports')
  for (const name of apis)
    assert.ok(publicEntries.has(name), filename + ': nonpublic import ' + name)
  assert.doesNotMatch(
    text,
    /\bvi\.(?!fn\()|\b(?:it|test)\.(?!each(?:[<(]))|\bdescribe\.|import\(|\b(?:process|fetch|XMLHttpRequest|WebSocket)\b/,
    filename + ': fixture requires an unsupported runtime dependency'
  )

  const cases = []
  const titles = new Set()
  function visit(node, suites = []) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'describe'
    ) {
      const [title, body] = node.arguments
      assert.ok(
        title && ts.isStringLiteral(title) && body,
        filename + ': expected a literal suite name'
      )
      visit(body, [...suites, title.text])
      return
    }
    const registration = ts.isCallExpression(node) ? node.expression : undefined
    const each =
      registration &&
      ts.isCallExpression(registration) &&
      ts.isPropertyAccessExpression(registration.expression) &&
      registration.expression.name.text === 'each' &&
      ts.isIdentifier(registration.expression.expression) &&
      ['it', 'test'].includes(registration.expression.expression.text)
    if (
      ts.isCallExpression(node) &&
      (each ||
        (ts.isIdentifier(node.expression) &&
          ['it', 'test'].includes(node.expression.text)))
    ) {
      const [title, body] = node.arguments
      assert.ok(
        title && ts.isStringLiteral(title) && body,
        filename + ': a case needs a literal title and callback'
      )
      const id = slug([...suites, title.text].join(' '))
      assert.match(id, /^[a-z][a-z0-9-]+$/)
      assert.ok(!titles.has(id), filename + ': duplicate case ID ' + id)
      titles.add(id)
      cases.push({
        id,
        title: title.text,
        displayTitle: each
          ? title.text.replace(/%[sdifjoO#]|\$[\w.]+/g, 'fixture')
          : title.text,
        parameterized: Boolean(each),
        start: body.getStart(source),
        end: body.getEnd()
      })
    }
    ts.forEachChild(node, (child) => visit(child, suites))
  }
  visit(source)
  assert.ok(cases.length > 0, filename + ': no cases')

  const fixture = source.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(source))
    .join('\n')
  const harness = bindings
    .filter((name) => !['expect', 'vi'].includes(name))
    .join(', ')
  const testImports = bindings.flatMap((name) =>
    name === 'vi' ? ['fn'] : name === 'expect' ? [name] : []
  )
  const module = [
    ...imports
      .filter((node) => node !== vitest)
      .map((node) => node.getText(source)),
    testImports.length
      ? 'import { ' + testImports.join(', ') + " } from 'storybook/test'"
      : '',
    "import { collectCases } from '../src/contract-runner'",
    bindings.includes('vi') ? 'const vi = { fn }' : '',
    'export const load = () => collectCases(({ ' + harness + ' }) => {',
    fixture,
    '})'
  ].join('\n')

  return { cases, apis, module }
}
