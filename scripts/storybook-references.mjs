import path from 'node:path'
import ts from 'typescript'
import { receiverIdentity, root } from './storybook-inventory.mjs'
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

function vueProps(checker, source) {
  for (const node of source.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      node.moduleSpecifier.text !== '@graphspotlight/vue'
    )
      continue
    const named = node.importClause?.namedBindings
    if (!named || !ts.isNamedImports(named)) continue
    const binding = named.elements.find(
      (element) => (element.propertyName ?? element.name).text === 'Graph'
    )
    if (binding) {
      const [constructor] = checker
        .getTypeAtLocation(binding.name)
        .getConstructSignatures()
      const instance = constructor?.getReturnType()
      const props = instance && checker.getPropertyOfType(instance, '$props')
      if (props) return checker.getTypeOfSymbolAtLocation(props, binding)
    }
  }
}

/** Resolve references through the built declaration entrypoints, without text matching. */
export function connectPublicReferences(inventory, targets, workspace = root) {
  const file = (relative) => path.resolve(workspace, relative)
  // Asked for every reference, but there are only a few hundred files.
  const relativeNames = new Map()
  const siteKey = (node) => {
    const source = node.getSourceFile()
    let name = relativeNames.get(source)
    if (name === undefined) {
      name = path.relative(workspace, source.fileName)
      relativeNames.set(source, name)
    }
    return name + ':' + node.getStart(source)
  }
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
        inventory.entries.flatMap(({ id, declaration }) => [
          [id, [file(declaration)]],
          // Shared helpers have no contract, but their callers need types.
          [id + '/internal', [file(path.dirname(declaration) + '/internal')]]
        ])
      )
    }
  )
  const checker = program.getTypeChecker()
  const byId = new Map(
    inventory.symbols.map((contract) => [contract.id, contract])
  )
  // `Props & RefAttributes` is a use of Props, and `handle?.close()` one of the
  // handle. A union of several types says nothing about which one was used.
  const isReceiver = (receiver, type) => {
    const given = type && checker.getNonNullableType(type)
    const candidates = given?.isIntersection() ? given.types : [given]
    return (
      receiver.key !== undefined &&
      candidates.some(
        (candidate) =>
          receiverIdentity(
            checker,
            workspace,
            candidate,
            receiver.specialized
          ) === receiver.key
      )
    )
  }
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
    const props = vueProps(checker, source)
    const componentBindings = new Map(
      props
        ? inventory.symbols
            .filter((row) => row.componentProp)
            .map((row) => [
              checker.getPropertyOfType(props, row.componentProp),
              row.id
            ])
        : []
    )
    const visited = new Set()
    const checkedDependencies = new Set()
    let checkingDependency = false
    const inCase = (node) =>
      node && node.getStart(source) >= start && node.getEnd() <= end
    const fixtureAt = (node) =>
      checkedFixture && (checkingDependency || inCase(node))
    const lines =
      verifyTypeEvidence || checkedFixture ? source.text.split(/\r?\n/) : []

    function use(id, node) {
      const contract = byId.get(id)
      if (!contract) return
      const mode = node && contract.kind !== 'type' ? usageMode(node) : 'type'
      const inFixture = fixtureAt(node)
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

    function selectedDiscriminant(at, key) {
      const parent = at.parent
      let choice
      if (
        ts.isPropertyAssignment(parent) &&
        ts.isObjectLiteralExpression(parent.parent)
      ) {
        const field = parent.parent.properties.find(
          (item) =>
            ts.isPropertyAssignment(item) &&
            (ts.isIdentifier(item.name) || ts.isStringLiteral(item.name)) &&
            item.name.text === key
        )
        if (field) choice = checker.getTypeAtLocation(field.initializer)
      } else if (ts.isPropertyAccessExpression(parent)) {
        if (parent.name.text === key) choice = checker.getTypeAtLocation(parent)
        else {
          const binding = checker.getPropertyOfType(
            checker.getTypeAtLocation(parent.expression),
            key
          )
          if (binding)
            choice = checker.getTypeOfSymbolAtLocation(binding, parent)
        }
      }
      if (choice?.isStringLiteral() || choice?.isNumberLiteral())
        return String(choice.value)
      if (
        choice &&
        choice.flags & (ts.TypeFlags.BooleanLiteral | ts.TypeFlags.Null)
      )
        return checker.typeToString(choice)
    }

    function useDeclaration(
      declaration,
      at,
      memberUse = false,
      assertion = false,
      receiverType
    ) {
      const declared = (byDeclaration.get(siteKey(declaration)) ?? []).filter(
        ({ conditions, overload, receiver }) =>
          (!receiver || isReceiver(receiver, receiverType)) &&
          (!overload ||
            (at &&
              ts.isCallExpression(at) &&
              checker.getResolvedSignature(at)?.declaration === declaration)) &&
          (!conditions?.length ||
            (at &&
              conditions.every(
                ({ name, value }) => selectedDiscriminant(at, name) === value
              )))
      )
      let matches = declared.filter(({ entry }) => importedEntries.has(entry))
      if (
        matches.length === 0 &&
        (verifyTypeEvidence || fixtureAt(at) || assertion) &&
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

    function add(
      symbol,
      at,
      memberUse = false,
      assertion = false,
      receiverType
    ) {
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
        useDeclaration(node, at, memberUse, assertion, receiverType)
        // A local helper used by the case may call a public SDK method.
        if (
          node.getSourceFile() === source &&
          (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node))
        ) {
          const callable =
            ts.isFunctionDeclaration(node) ||
            (node.initializer &&
              (ts.isArrowFunction(node.initializer) ||
                ts.isFunctionExpression(node.initializer)))
          const directCall =
            (ts.isCallExpression(at.parent) || ts.isNewExpression(at.parent)) &&
            at.parent.expression === at
          const checked =
            fixtureAt(at) &&
            usageMode(at) === 'runtime' &&
            (!callable || directCall)
          if (checked && !checkedDependencies.has(node)) {
            checkedDependencies.add(node)
            const enclosing = checkingDependency
            checkingDependency = true
            try {
              ts.forEachChild(node, inspect)
            } finally {
              checkingDependency = enclosing
            }
          } else if (!alreadyVisited && !checkingDependency) {
            ts.forEachChild(node, inspect)
          }
        }
      }
    }

    function inspectMember(type, key, at) {
      add(checkedProperty(checker, type, key), at, true, false, type)
    }

    function inspect(node) {
      if (fixtureAt(node) && ts.isFunctionDeclaration(node)) return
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
          visitAssertedMembers(checker, node, (member, at, receiverType) =>
            add(member, at, true, true, receiverType)
          )
        const declaration = checker.getResolvedSignature(node)?.declaration
        if (
          declaration &&
          (ts.isMethodDeclaration(declaration) ||
            ts.isMethodSignature(declaration) ||
            ts.isCallSignatureDeclaration(declaration))
        )
          useDeclaration(
            declaration,
            node,
            true,
            false,
            ts.isPropertyAccessExpression(node.expression) ||
              ts.isElementAccessExpression(node.expression)
              ? checker.getTypeAtLocation(node.expression.expression)
              : undefined
          )
      }
      if (ts.isIdentifier(node) || ts.isStringLiteral(node)) {
        const parent = node.parent
        const propertyAccess =
          parent &&
          ts.isPropertyAccessExpression(parent) &&
          parent.name === node
        if (propertyAccess)
          inspectMember(
            checker.getTypeAtLocation(parent.expression),
            node.text,
            node
          )
        else add(checker.getSymbolAtLocation(node), node)
        if (
          parent &&
          ts.isElementAccessExpression(parent) &&
          parent.argumentExpression === node &&
          ts.isStringLiteral(node)
        )
          inspectMember(
            checker.getTypeAtLocation(parent.expression),
            node.text,
            node
          )
        if (
          ts.isStringLiteral(node) &&
          ts.isLiteralTypeNode(parent) &&
          ts.isIndexedAccessTypeNode(parent.parent) &&
          parent.parent.indexType === parent
        )
          inspectMember(
            checker.getTypeFromTypeNode(parent.parent.objectType),
            node.text,
            node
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
          const literal = parent.parent
          const declared = checker.getContextualType(literal)
          const nonNullable = declared && checker.getNonNullableType(declared)
          const candidates = nonNullable?.isUnion()
            ? nonNullable.types.filter((candidate) =>
                checker.isTypeAssignableTo(
                  checker.getTypeAtLocation(literal),
                  candidate
                )
              )
            : []
          const contextual =
            candidates.length === 1
              ? candidates[0]
              : declared && objectContractType(checker, declared, literal)
          add(contextual?.aliasSymbol ?? contextual?.symbol, node)
          const property =
            contextual && checkedProperty(checker, contextual, node.text)
          add(property, node, true, false, contextual)
          const componentContract = property && componentBindings.get(property)
          if (componentContract) use(componentContract, node)
          if (contextual && !property) {
            const actual = checker.getTypeAtLocation(parent.parent)
            const objects = (
              contextual.isUnion() ? contextual.types : [contextual]
            ).filter((candidate) =>
              checker.isTypeAssignableTo(actual, candidate)
            )
            const signatures = objects.map(
              (candidate) =>
                checker.getIndexInfoOfType(candidate, ts.IndexKind.String)
                  ?.declaration
            )
            const [signature] = signatures
            if (
              signature &&
              signatures.every((candidate) => candidate === signature)
            )
              useDeclaration(signature, node, true)
          }
        }
        if (
          parent &&
          ts.isBindingElement(parent) &&
          !parent.dotDotDotToken &&
          (parent.propertyName ?? parent.name) === node &&
          ts.isObjectBindingPattern(parent.parent)
        ) {
          const input = checker.getTypeAtLocation(parent.parent)
          inspectMember(input, node.text, node)
        }
        if (parent && ts.isJsxAttribute(parent) && parent.name === node) {
          const props = checker.getContextualType(parent.parent)
          add(props?.aliasSymbol ?? props?.symbol, node)
          if (props) inspectMember(props, node.text, node)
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
