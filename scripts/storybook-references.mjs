import path from 'node:path'
import ts from 'typescript'
import { root } from './storybook-inventory.mjs'
import {
  checkedProperty,
  objectContractType,
  visitAssertedMembers
} from './storybook-assertion-evidence.mjs'

function usageMode(node) {
  for (let cursor = node; cursor; cursor = cursor.parent) {
    if (ts.isTypeNode(cursor) || ts.isInterfaceDeclaration(cursor))
      return 'type'
    if (ts.isStatement(cursor)) break
  }
  return 'runtime'
}

/** Resolve references through the built declaration entrypoints, without text matching. */
export function connectPublicReferences(inventory, targets, workspace = root) {
  const file = (relative) => path.resolve(workspace, relative)
  const siteKey = (node) =>
    path.relative(workspace, node.getSourceFile().fileName) +
    ':' +
    node.getStart()
  const program = ts.createProgram(
    [...new Set(targets.map(({ relative }) => file(relative)))],
    {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      strict: true,
      skipLibCheck: true,
      allowArbitraryExtensions: true,
      paths: Object.fromEntries(
        inventory.entries.map(({ id, declaration }) => [
          id,
          [file(declaration)]
        ])
      )
    }
  )
  const checker = program.getTypeChecker()
  const byId = new Map(
    inventory.symbols.map((contract) => [contract.id, contract])
  )
  const diagnosticsBySource = new Map()
  const evidence = new Map()
  const byDeclaration = new Map()
  for (const contract of inventory.symbols) {
    for (const key of contract.locations) {
      if (!byDeclaration.has(key)) byDeclaration.set(key, [])
      byDeclaration.get(key).push(contract)
    }
  }

  for (const {
    relative,
    story,
    start,
    end,
    verifyTypeEvidence,
    fixtureAssertions,
    typedExample
  } of targets) {
    const source = program.getSourceFile(file(relative))
    if (!source) throw new Error('Cannot inspect ' + relative)
    if (
      (verifyTypeEvidence || fixtureAssertions) &&
      !diagnosticsBySource.has(source)
    )
      diagnosticsBySource.set(source, program.getSemanticDiagnostics(source))
    const errors = diagnosticsBySource.get(source)
    if (verifyTypeEvidence && errors.length)
      throw new Error(
        ts.formatDiagnosticsWithColorAndContext(errors, {
          getCanonicalFileName: (fileName) => fileName,
          getCurrentDirectory: () => workspace,
          getNewLine: () => '\n'
        })
      )
    const checkedFixture = fixtureAssertions && errors?.length === 0
    const references = new Set(story.references)
    const importedEntries = new Set(
      source.statements
        .filter(ts.isImportDeclaration)
        .map(({ moduleSpecifier }) => moduleSpecifier.text)
    )
    const visited = new Set()
    const lines =
      verifyTypeEvidence || checkedFixture ? source.text.split(/\r?\n/) : []

    function use(id, node) {
      const contract = byId.get(id)
      if (!contract) return
      const mode = node && contract.kind !== 'type' ? usageMode(node) : 'type'
      const inFixture =
        checkedFixture &&
        node &&
        node.getStart(source) >= start &&
        node.getEnd() <= end
      const record = verifyTypeEvidence || inFixture
      if (
        record &&
        mode === 'type' &&
        (contract.kind === 'value' || contract.category === 'method')
      )
        return
      references.add(id)
      if (!record || !node) return
      if (
        evidence.get(id)?.mode === 'runtime' ||
        (mode === 'type' && evidence.has(id))
      )
        return
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source)
      )
      evidence.set(id, {
        story: story.id,
        source: relative,
        line: line + 1,
        code: lines[line].trim(),
        mode,
        ...(inFixture && { fixture: true }),
        ...(typedExample && { example: true })
      })
    }

    function useDeclaration(
      declaration,
      at,
      memberUse = false,
      assertion = false
    ) {
      const declared = byDeclaration.get(siteKey(declaration)) ?? []
      let matches = declared.filter(({ entry }) => importedEntries.has(entry))
      if (
        matches.length === 0 &&
        (verifyTypeEvidence || assertion) &&
        memberUse
      ) {
        const [first] = declared
        if (
          first?.kind === 'member' &&
          (declared.length === 1 ||
            (first.canonical &&
              declared.every((row) => row.canonical === first.canonical)))
        ) {
          // A typed returned value or callback argument can expose a public
          // member from another package without an explicit import of its type.
          matches = [first]
        }
      }
      for (const contract of matches) {
        use(contract.id, at)
        if (contract.kind === 'member') {
          const owner = contract.id.slice(
            0,
            contract.id.indexOf('.', contract.id.lastIndexOf('#') + 1)
          )
          if (
            byId.get(owner)?.kind === 'type' ||
            importedEntries.has(contract.entry)
          )
            use(owner, at)
        }
      }
    }

    function add(symbol, at, memberUse = false, assertion = false) {
      if (!symbol) return
      if (symbol.flags & ts.SymbolFlags.Alias) {
        const imported = symbol.declarations?.find(ts.isImportSpecifier)
        if (imported) {
          const owner = imported.parent.parent.parent
          const id =
            owner.moduleSpecifier.text +
            '#' +
            (imported.propertyName ?? imported.name).text
          if (byId.has(id)) use(id, at)
        }
        symbol = checker.getAliasedSymbol(symbol)
      }
      if (!symbol) return
      const alreadyVisited = visited.has(symbol)
      visited.add(symbol)
      for (const node of symbol.declarations ?? []) {
        useDeclaration(node, at, memberUse, assertion)
        // A local helper used by the case may call a public SDK method.
        if (
          !alreadyVisited &&
          node.getSourceFile() === source &&
          (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node))
        )
          ts.forEachChild(node, inspect)
      }
    }

    function inspect(node) {
      if (ts.isNewExpression(node)) {
        const declaration = checker.getResolvedSignature(node)?.declaration
        if (declaration && ts.isConstructorDeclaration(declaration))
          useDeclaration(declaration, node)
      }
      if (ts.isCallExpression(node)) {
        if (
          checkedFixture &&
          node.getStart(source) >= start &&
          node.getEnd() <= end
        )
          visitAssertedMembers(checker, node, (member, at) =>
            add(member, at, true, true)
          )
        const declaration = checker.getResolvedSignature(node)?.declaration
        if (
          declaration &&
          (ts.isMethodDeclaration(declaration) ||
            ts.isMethodSignature(declaration) ||
            ts.isCallSignatureDeclaration(declaration))
        )
          useDeclaration(declaration, node, true)
      }
      if (ts.isIdentifier(node) || ts.isStringLiteral(node)) {
        const parent = node.parent
        const propertyAccess =
          parent &&
          ts.isPropertyAccessExpression(parent) &&
          parent.name === node
        if (propertyAccess)
          add(
            checkedProperty(
              checker,
              checker.getTypeAtLocation(parent.expression),
              node.text
            ),
            node,
            true
          )
        else add(checker.getSymbolAtLocation(node), node)
        if (
          parent &&
          ts.isElementAccessExpression(parent) &&
          parent.argumentExpression === node &&
          ts.isStringLiteral(node)
        )
          add(
            checkedProperty(
              checker,
              checker.getTypeAtLocation(parent.expression),
              node.text
            ),
            node,
            true
          )
        if (
          parent &&
          ts.isShorthandPropertyAssignment(parent) &&
          parent.name === node
        )
          add(checker.getShorthandAssignmentValueSymbol(parent), node)
        if (
          parent &&
          (ts.isPropertyAssignment(parent) ||
            ts.isShorthandPropertyAssignment(parent) ||
            ts.isMethodDeclaration(parent)) &&
          parent.name === node &&
          ts.isObjectLiteralExpression(parent.parent)
        ) {
          const declared = checker.getContextualType(parent.parent)
          const contextual =
            declared && objectContractType(checker, declared, parent.parent)
          add(contextual?.aliasSymbol ?? contextual?.symbol, node)
          add(
            contextual && checkedProperty(checker, contextual, node.text),
            node,
            true
          )
        }
        if (
          parent &&
          ts.isBindingElement(parent) &&
          !parent.dotDotDotToken &&
          (parent.propertyName ?? parent.name) === node &&
          ts.isObjectBindingPattern(parent.parent)
        ) {
          const input = checker.getTypeAtLocation(parent.parent)
          add(checkedProperty(checker, input, node.text), node, true)
        }
        if (parent && ts.isJsxAttribute(parent) && parent.name === node) {
          const props = checker.getContextualType(parent.parent)
          add(props?.aliasSymbol ?? props?.symbol, node)
          add(props && checkedProperty(checker, props, node.text), node, true)
        }
      }
      ts.forEachChild(node, inspect)
    }

    function findCase(node) {
      if (node.getEnd() <= start || node.getStart() >= end) return
      if (node.getStart() >= start && node.getEnd() <= end) inspect(node)
      else ts.forEachChild(node, findCase)
    }
    if (start === undefined) {
      for (const node of source.statements.filter(
        (item) => !ts.isImportDeclaration(item)
      ))
        inspect(node)
    } else findCase(source)
    story.references = [...references].sort()
    story.search += ' ' + story.references.join(' ')
  }
  return evidence
}
