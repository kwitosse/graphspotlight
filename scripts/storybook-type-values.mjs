import assert from 'node:assert/strict'
import ts from 'typescript'

/** Accept authored cases for a closed public string-literal union only. */
export function publicTypeValues(inventory, configurations) {
  const known = new Map(inventory.symbols.map((row) => [row.id, row]))
  const rows = new Map()
  const source = [
    'type Exhaustive<T extends never> = T',
    'type ExactValues<Contract, Supplied> = Exclude<Contract, Supplied> | Exclude<Supplied, Contract>'
  ]
  for (const [id, cases] of Object.entries(configurations)) {
    const contract = known.get(id)
    assert.equal(
      contract?.kind,
      'type',
      'Expected a pure published type: ' + id
    )
    assert.match(contract.name, /^[A-Za-z][A-Za-z0-9_]*$/)
    const [node] = ts.createSourceFile(
      'contract.ts',
      contract.declaration,
      ts.ScriptTarget.Latest,
      true
    ).statements
    assert.ok(
      node &&
        ts.isTypeAliasDeclaration(node) &&
        !node.typeParameters &&
        ts.isUnionTypeNode(node.type),
      'Expected a closed union: ' + id
    )
    const accepted = node.type.types.map((item) => {
      assert.ok(
        ts.isLiteralTypeNode(item) && ts.isStringLiteral(item.literal),
        'Expected a string alternative: ' + id
      )
      return item.literal.text
    })
    assert.ok(
      Array.isArray(cases) &&
        cases.every(
          (row) =>
            Array.isArray(row) &&
            row.length === 2 &&
            typeof row[0] === 'string' &&
            typeof row[1] === 'string' &&
            row[1].trim().length > 12
        ),
      'Expected a description of each alternative: ' + id
    )
    assert.deepEqual(
      cases.map(([value]) => value).sort(),
      accepted.sort(),
      'Values differ from the public declaration: ' + id
    )
    const index = rows.size + 1
    const values = JSON.stringify(cases.map(([value]) => value))
    const example =
      'import type { ' +
      contract.name +
      ' } from ' +
      JSON.stringify(contract.entry) +
      '\n' +
      'const admitted = ' +
      values +
      ' as const satisfies readonly ' +
      contract.name +
      '[]'
    source.push(
      'import type { ' +
        contract.name +
        ' as Contract' +
        index +
        ' } from ' +
        JSON.stringify(contract.entry),
      'const values' +
        index +
        ' = ' +
        values +
        ' as const satisfies readonly Contract' +
        index +
        '[]',
      'export type Checked' +
        index +
        ' = Exhaustive<ExactValues<Contract' +
        index +
        ', (typeof values' +
        index +
        ')[number]>>'
    )
    rows.set(id, { example, cases })
  }
  return { rows, source: source.join('\n') + '\n' }
}
