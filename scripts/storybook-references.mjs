import path from 'node:path'
import ts from 'typescript'
import { root } from './storybook-inventory.mjs'

const siteKey = (node) =>
  path.relative(root, node.getSourceFile().fileName) + ':' + node.getStart()

function usageMode(node) {
  for (let cursor = node; cursor; cursor = cursor.parent) {
    if (ts.isTypeNode(cursor) || ts.isInterfaceDeclaration(cursor))
      return 'type'
    if (ts.isStatement(cursor)) break
  }
  return 'runtime'
}

/** Resolve references through the built declaration entrypoints, without text matching. */
export function connectPublicReferences(inventory, targets) {
  const file = (relative) => path.resolve(root, relative)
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
  const typedSources = new Set()
  const evidence = new Map()
  const byDeclaration = new Map()
  for (const contract of inventory.symbols) {
    for (const key of contract.locations) {
      if (!byDeclaration.has(key)) byDeclaration.set(key, [])
      byDeclaration.get(key).push(contract)
    }
  }

  for (const { relative, story, start, end, verifyTypeEvidence } of targets) {
    const source = program.getSourceFile(file(relative))
    if (!source) throw new Error('Cannot inspect ' + relative)
    if (verifyTypeEvidence && !typedSources.has(source)) {
      const errors = program.getSemanticDiagnostics(source)
      if (errors.length)
        throw new Error(
          ts.formatDiagnosticsWithColorAndContext(errors, {
            getCanonicalFileName: (fileName) => fileName,
            getCurrentDirectory: () => root,
            getNewLine: () => '\n'
          })
        )
      typedSources.add(source)
    }
    const references = new Set(story.references)
    const importedEntries = new Set(
      source.statements
        .filter(ts.isImportDeclaration)
        .map(({ moduleSpecifier }) => moduleSpecifier.text)
    )
    const visited = new Set()
    const lines = verifyTypeEvidence ? source.text.split(/\r?\n/) : []

    function use(id, node) {
      references.add(id)
      if (!verifyTypeEvidence || !node) return
      const mode = usageMode(node)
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
        mode
      })
    }

    function useDeclaration(declaration, at) {
      for (const contract of byDeclaration.get(siteKey(declaration)) ?? []) {
        if (!importedEntries.has(contract.entry)) continue
        use(contract.id, at)
        if (contract.kind === 'member')
          use(contract.id.slice(0, contract.id.lastIndexOf('.')), at)
      }
    }

    function add(symbol, at) {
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
        useDeclaration(node, at)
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
      if (ts.isIdentifier(node) || ts.isStringLiteral(node)) {
        add(checker.getSymbolAtLocation(node), node)
        const parent = node.parent
        if (
          parent &&
          (ts.isPropertyAssignment(parent) ||
            ts.isShorthandPropertyAssignment(parent) ||
            ts.isMethodDeclaration(parent)) &&
          parent.name === node &&
          ts.isObjectLiteralExpression(parent.parent)
        ) {
          const contextual = checker.getContextualType(parent.parent)
          add(contextual?.aliasSymbol ?? contextual?.symbol, node)
          add(
            contextual && checker.getPropertyOfType(contextual, node.text),
            node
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
          add(checker.getPropertyOfType(input, node.text), node)
        }
        if (parent && ts.isJsxAttribute(parent) && parent.name === node) {
          const props = checker.getContextualType(parent.parent)
          add(props?.aliasSymbol ?? props?.symbol, node)
          add(props && checker.getPropertyOfType(props, node.text), node)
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
