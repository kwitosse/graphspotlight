import path from 'node:path'
import ts from 'typescript'
import { root } from './storybook-inventory.mjs'

const siteKey = (node) =>
  path.relative(root, node.getSourceFile().fileName) + ':' + node.getStart()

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
  const byDeclaration = new Map()
  for (const contract of inventory.symbols) {
    for (const key of contract.locations) {
      if (!byDeclaration.has(key)) byDeclaration.set(key, [])
      byDeclaration.get(key).push(contract)
    }
  }

  for (const { relative, story, start, end } of targets) {
    const source = program.getSourceFile(file(relative))
    if (!source) throw new Error('Cannot inspect ' + relative)
    const references = new Set(story.references)
    const importedEntries = new Set(
      source.statements
        .filter(ts.isImportDeclaration)
        .map(({ moduleSpecifier }) => moduleSpecifier.text)
    )
    const visited = new Set()

    function add(symbol) {
      if (!symbol) return
      if (symbol.flags & ts.SymbolFlags.Alias) {
        const imported = symbol.declarations?.find(ts.isImportSpecifier)
        if (imported) {
          const owner = imported.parent.parent.parent
          const id =
            owner.moduleSpecifier.text +
            '#' +
            (imported.propertyName ?? imported.name).text
          const contract = inventory.symbols.find((item) => item.id === id)
          if (contract) references.add(id)
        }
        symbol = checker.getAliasedSymbol(symbol)
      }
      if (!symbol || visited.has(symbol)) return
      visited.add(symbol)
      for (const node of symbol.declarations ?? []) {
        for (const contract of byDeclaration.get(siteKey(node)) ?? []) {
          if (importedEntries.has(contract.entry)) {
            references.add(contract.id)
            if (contract.kind === 'member')
              references.add(contract.id.slice(0, contract.id.lastIndexOf('.')))
          }
        }
        // A local helper used by the case may call a public SDK method.
        if (
          node.getSourceFile() === source &&
          (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node))
        )
          ts.forEachChild(node, inspect)
      }
    }

    function inspect(node) {
      if (ts.isIdentifier(node) || ts.isStringLiteral(node)) {
        add(checker.getSymbolAtLocation(node))
        const parent = node.parent
        if (
          parent &&
          ts.isPropertyAssignment(parent) &&
          parent.name === node &&
          ts.isObjectLiteralExpression(parent.parent)
        ) {
          const contextual = checker.getContextualType(parent.parent)
          add(contextual?.aliasSymbol ?? contextual?.symbol)
          add(contextual && checker.getPropertyOfType(contextual, node.text))
        }
        if (parent && ts.isJsxAttribute(parent) && parent.name === node) {
          const props = checker.getContextualType(parent.parent)
          add(props?.aliasSymbol ?? props?.symbol)
          add(props && checker.getPropertyOfType(props, node.text))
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
}
