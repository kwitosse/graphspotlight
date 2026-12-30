import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const catalog = path.join(root, 'apps/storybook')
export const readJson = (filename) => JSON.parse(readFileSync(filename, 'utf8'))

export const standaloneDemos = [
  {
    id: 'angular-basic',
    title: 'Use the Angular graph component',
    section: 'angular',
    task: 'integration',
    description: 'Bind data, styles and events to one Angular component.',
    prompt:
      'Inspect the inputs, select a node, add a service, then submit and recover from an invalid update.',
    previewPath: '../angular/basic/index.html',
    sourcePath: 'examples/angular/basic/src/main.ts',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['angular binding', 'lifecycle']
  },
  {
    id: 'svelte-basic',
    title: 'Use the Svelte graph component',
    section: 'svelte',
    task: 'integration',
    description: 'Pass data and callbacks to one Svelte component.',
    prompt:
      'Select a node, add a service, then remount and check the new graph.',
    previewPath: '../svelte/basic/index.html',
    sourcePath: 'examples/svelte/basic/src/App.svelte',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['svelte binding', 'lifecycle']
  },
  {
    id: 'vue-building-blocks',
    title: 'Add groups, a minimap and a tree in Vue',
    section: 'vue',
    task: 'integration',
    description:
      'Draw groups that open and close, add zoom buttons and a minimap, and collapse the branches of a tree in Vue.',
    prompt:
      'Close a group with its button, move in the minimap, then close a branch of the org chart.',
    previewPath: '../vue/building-blocks/index.html',
    sourcePath: 'examples/vue/building-blocks/src/main.ts',
    guidePath: '/docs/concepts/vue.html',
    features: [
      'vue binding',
      'groups',
      'minimap',
      'zoom controls',
      'collapsible tree'
    ]
  },
  {
    id: 'svelte-building-blocks',
    title: 'Add groups, a minimap and a tree in Svelte',
    section: 'svelte',
    task: 'integration',
    description:
      'Draw groups that open and close, add zoom buttons and a minimap, and collapse the branches of a tree in Svelte.',
    prompt:
      'Close a group with its button, move in the minimap, then close a branch of the org chart.',
    previewPath: '../svelte/building-blocks/index.html',
    sourcePath: 'examples/svelte/building-blocks/src/App.svelte',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: [
      'svelte binding',
      'groups',
      'minimap',
      'zoom controls',
      'collapsible tree'
    ]
  },
  {
    id: 'angular-building-blocks',
    title: 'Add groups, a minimap and a tree in Angular',
    section: 'angular',
    task: 'integration',
    description:
      'Draw groups that open and close, add zoom buttons and a minimap, and collapse the branches of a tree in Angular.',
    prompt:
      'Close a group with its button, move in the minimap, then close a branch of the org chart.',
    previewPath: '../angular/building-blocks/index.html',
    sourcePath: 'examples/angular/building-blocks/src/main.ts',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: [
      'angular binding',
      'groups',
      'minimap',
      'zoom controls',
      'collapsible tree'
    ]
  },
  {
    id: 'vue-node-cards',
    title: 'Draw nodes as your own Vue components',
    section: 'vue',
    task: 'integration',
    description:
      'Fill the node slot with your own card, put a button in it and lead lines to the rows of a table.',
    prompt:
      'Close a table with its button, drag a card, then click a column to see its path.',
    previewPath: '../vue/node-cards/index.html',
    sourcePath: 'examples/vue/node-cards/src/main.ts',
    guidePath: '/docs/concepts/vue.html',
    features: ['vue binding', 'HTML nodes', 'rows inside a card']
  },
  {
    id: 'svelte-node-cards',
    title: 'Draw nodes as your own Svelte components',
    section: 'svelte',
    task: 'integration',
    description:
      'Fill the node snippet with your own card, put a button in it and lead lines to the rows of a table.',
    prompt:
      'Close a table with its button, drag a card, then click a column to see its path.',
    previewPath: '../svelte/node-cards/index.html',
    sourcePath: 'examples/svelte/node-cards/src/App.svelte',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['svelte binding', 'HTML nodes', 'rows inside a card']
  },
  {
    id: 'angular-node-cards',
    title: 'Draw nodes as your own Angular components',
    section: 'angular',
    task: 'integration',
    description:
      'Fill an ng-template with your own card, put a button in it and lead lines to the rows of a table.',
    prompt:
      'Close a table with its button, drag a card, then click a column to see its path.',
    previewPath: '../angular/node-cards/index.html',
    sourcePath: 'examples/angular/node-cards/src/main.ts',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['angular binding', 'HTML nodes', 'rows inside a card']
  },
  {
    id: 'vue-standalone-27',
    title: 'Use the engine in Vue 2.7',
    section: 'vue',
    task: 'integration',
    description:
      'Run the engine, Canvas renderer and DOM input in Vue 2.7. The Vue component needs Vue 3.3 or later.',
    prompt:
      'Select a node, update the graph, change the camera, then unmount and remount the Canvas.',
    previewPath: '../vue/standalone-2-7/index.html',
    sourcePath: 'examples/vue/standalone-2.7/main.ts',
    guidePath: '/docs/concepts/vue.html',
    features: [
      'Vue 2.7',
      'standalone SDK',
      'graph lifecycle',
      'Canvas and DOM input'
    ]
  }
]

function publicTargets(exports) {
  if (typeof exports === 'string') return [exports]
  if (Array.isArray(exports)) return exports.flatMap(publicTargets)
  return Object.values(exports).flatMap(publicTargets)
}

// Enough to tell some ten thousand signatures apart in a published file.
const hash = (value) =>
  createHash('sha256').update(value).digest('hex').slice(0, 16)
const location = (base, node) =>
  path.relative(base, node.getSourceFile().fileName) + ':' + node.getStart()
const byId = (a, b) => a.id.localeCompare(b.id, 'en')
const isPrivate = (node) =>
  (node.name !== undefined && ts.isPrivateIdentifier(node.name)) ||
  (ts.getCombinedModifierFlags(node) &
    (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) !==
    0 ||
  ts.getJSDocTags(node).some((tag) => tag.tagName.text === 'internal')

function unwrapShape(node) {
  if (
    ts.isParenthesizedTypeNode(node) ||
    (ts.isTypeOperatorNode(node) &&
      node.operator === ts.SyntaxKind.ReadonlyKeyword)
  )
    return unwrapShape(node.type)
  if (
    ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    ['Readonly', 'Promise'].includes(node.typeName.text) &&
    node.typeArguments?.length === 1
  )
    return unwrapShape(node.typeArguments[0])
  if (
    ts.isImportTypeNode(node) &&
    node.qualifier?.getText() === 'InputSignal' &&
    node.typeArguments?.length === 1
  )
    return unwrapShape(node.typeArguments[0])
  return node
}

function literalChoices(shape, name) {
  const literal = unwrapShape(shape)
  if (!ts.isTypeLiteralNode(literal)) return []
  const field = literal.members.find(
    (member) =>
      ts.isPropertySignature(member) &&
      !member.questionToken &&
      member.name.getText() === name &&
      member.type
  )
  if (!field) return []
  const choices = ts.isUnionTypeNode(field.type)
    ? field.type.types
    : [field.type]
  return choices.every(ts.isLiteralTypeNode)
    ? choices.map(({ literal }) =>
        ts.isStringLiteral(literal) ? literal.text : literal.getText()
      )
    : []
}

function literalDiscriminants(literal, alternatives) {
  for (const name of [
    'kind',
    'type',
    'status',
    'ok',
    'state',
    'format',
    'mode',
    'op',
    'phase',
    'action'
  ]) {
    const values = literalChoices(literal, name)
    if (
      values.length &&
      alternatives.every(
        (shape) =>
          shape === literal ||
          literalChoices(shape, name).every((value) => !values.includes(value))
      )
    )
      return values.map((value) => ({ name, value }))
  }
  return []
}

function memberName(member) {
  return ts.isConstructorDeclaration(member)
    ? 'new'
    : (member.name?.getText() ?? ts.SyntaxKind[member.kind])
}

function packageSymbol(checker, name) {
  const symbol = checker.getSymbolAtLocation(name)
  return symbol?.flags & ts.SymbolFlags.Alias
    ? checker.getAliasedSymbol(symbol)
    : symbol
}

/** Give an instantiated type a stable identity in separate compiler programs. */
export function receiverIdentity(checker, base, type, specialized = false) {
  if (!type || type.isUnionOrIntersection()) return undefined
  const symbol = type.aliasSymbol ?? type.getSymbol()
  const declarations = symbol?.getDeclarations()
  if (!declarations?.length)
    return specialized ? checker.typeToString(type) : undefined
  const sites = declarations.map((node) => location(base, node)).sort()
  if (!specialized) return JSON.stringify(sites)
  const args =
    type.aliasTypeArguments ??
    (type.objectFlags & ts.ObjectFlags.Reference
      ? checker.getTypeArguments(type)
      : [])
  return JSON.stringify([
    sites,
    args.map((argument) => receiverIdentity(checker, base, argument, true))
  ])
}

function inventoryShapeReader(checker, base, exports, packageRoots) {
  const ownedDeclarations = (name) => {
    const symbol = packageSymbol(checker, name)
    if (!symbol || exports.has(symbol)) return []
    return (symbol.getDeclarations() ?? []).filter(
      (node) =>
        !isPrivate(node) &&
        packageRoots.some((prefix) =>
          node.getSourceFile().fileName.startsWith(prefix)
        ) &&
        (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node))
    )
  }

  function* signatureFields(node, prefix, trail) {
    for (const param of node.parameters ?? []) {
      if (param.type)
        yield* shapeFields(
          param.type,
          prefix + '(' + param.name.getText() + ').',
          [],
          undefined,
          trail
        )
    }
    if (node.type)
      yield* shapeFields(node.type, prefix + 'result.', [], undefined, trail)
  }

  function* memberFields(
    owner,
    branch,
    conditions,
    sharedBranch,
    trail,
    receiver
  ) {
    for (const member of owner.members) {
      if (isPrivate(member)) continue
      yield [branch, member, conditions, undefined, receiver]
      if (sharedBranch === null) continue
      const prefix = sharedBranch + memberName(member) + '.'
      if (member.parameters) yield* signatureFields(member, prefix, trail)
      else if (member.type)
        yield* shapeFields(member.type, prefix, [], undefined, trail)
    }
    for (const clause of owner.heritageClauses ?? []) {
      if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue
      for (const parent of clause.types) {
        for (const declaration of ownedDeclarations(parent.expression)) {
          if (trail.includes(declaration)) continue
          const identity = receiver ?? {
            key: receiverIdentity(
              checker,
              base,
              checker.getTypeAtLocation(owner)
            ),
            specialized: false
          }
          const inherited = [...trail, declaration]
          if (ts.isInterfaceDeclaration(declaration))
            yield* memberFields(
              declaration,
              branch,
              conditions,
              sharedBranch,
              inherited,
              identity
            )
          else
            yield* shapeFields(
              declaration.type,
              branch,
              conditions,
              sharedBranch,
              inherited,
              identity
            )
        }
      }
    }
  }

  function* shapeFields(
    node,
    branch = '',
    conditions = [],
    sharedBranch = branch,
    trail = [],
    receiver
  ) {
    const shape = unwrapShape(node)
    if (ts.isTypeLiteralNode(shape)) {
      yield* memberFields(
        shape,
        branch,
        conditions,
        sharedBranch,
        trail,
        receiver
      )
    } else if (ts.isIntersectionTypeNode(shape)) {
      for (const type of shape.types)
        yield* shapeFields(
          type,
          branch,
          conditions,
          sharedBranch,
          trail,
          receiver
        )
    } else if (ts.isUnionTypeNode(shape)) {
      const alternatives = shape.types.filter(
        (type) =>
          !(
            (ts.isLiteralTypeNode(type) &&
              type.literal.kind === ts.SyntaxKind.NullKeyword) ||
            type.kind === ts.SyntaxKind.UndefinedKeyword
          )
      )
      if (alternatives.length === 1) {
        yield* shapeFields(
          alternatives[0],
          branch,
          conditions,
          sharedBranch,
          trail,
          receiver
        )
        return
      }
      for (const [index, type] of alternatives.entries()) {
        const variants = literalDiscriminants(type, alternatives)
        if (!variants.length)
          yield* shapeFields(
            type,
            branch + '[variant=' + (index + 1) + '].',
            conditions,
            undefined,
            trail,
            receiver
          )
        for (const [offset, variant] of variants.entries()) {
          const id = '[' + variant.name + '=' + variant.value + '].'
          const multiple = variants.length > 1
          const narrowed = multiple ? [...conditions, variant] : conditions
          const childBranch = !multiple
            ? branch + id
            : offset === 0
              ? branch +
                '[' +
                variant.name +
                '=' +
                variants.map(({ value }) => value).join('|') +
                '].'
              : null
          yield* shapeFields(
            type,
            branch + id,
            narrowed,
            childBranch,
            trail,
            receiver
          )
        }
      }
    } else if (ts.isArrayTypeNode(shape)) {
      yield* shapeFields(
        shape.elementType,
        branch.replace(/\.$/, '') + '[].',
        [],
        undefined,
        trail
      )
    } else if (ts.isFunctionTypeNode(shape)) {
      yield* signatureFields(shape, branch, trail)
    } else if (ts.isTypeReferenceNode(shape)) {
      const typeName = shape.typeName.getText()
      const args = shape.typeArguments
      if (typeName === 'ReadonlyMap' && args?.length === 2) {
        yield* shapeFields(args[1], branch + 'values[].', [], undefined, trail)
        return
      }
      if (['Array', 'ReadonlyArray'].includes(typeName) && args?.length === 1) {
        yield* shapeFields(
          args[0],
          branch.replace(/\.$/, '') + '[].',
          [],
          undefined,
          trail
        )
        return
      }
      const type = checker.getTypeFromTypeNode(shape)
      const effective = receiver ?? {
        key: receiverIdentity(checker, base, type, true),
        specialized: true
      }
      for (const declaration of ownedDeclarations(shape.typeName)) {
        if (trail.includes(declaration)) continue
        const reachable = [...trail, declaration]
        if (ts.isInterfaceDeclaration(declaration))
          yield* memberFields(
            declaration,
            branch,
            conditions,
            sharedBranch,
            reachable,
            effective
          )
        else
          yield* shapeFields(
            declaration.type,
            branch,
            conditions,
            sharedBranch,
            reachable,
            effective
          )
      }
    }
  }

  return function* publicMembers(declaration) {
    if (
      ts.isClassDeclaration(declaration) ||
      ts.isInterfaceDeclaration(declaration)
    )
      yield* memberFields(declaration, '', [], '', [declaration])
    else if (ts.isFunctionDeclaration(declaration))
      yield* signatureFields(declaration, '', [declaration])
    else if (declaration.type)
      yield* shapeFields(declaration.type, '', [], undefined, [declaration])
  }
}

function* vueComponentMembers(declaration) {
  const component = declaration.type
  const props = component?.typeArguments?.[0]?.typeArguments?.[0]
  const events = component?.typeArguments?.[7]
  if (
    !component ||
    !ts.isImportTypeNode(component) ||
    component.qualifier?.getText() !== 'DefineComponent' ||
    !props ||
    !ts.isTypeLiteralNode(props) ||
    !events ||
    !ts.isTypeLiteralNode(events)
  )
    throw new Error('Review the published Vue Graph props and events')
  for (const member of props.members)
    yield ['props.', member, [], member.name.text]
  for (const member of events.members) {
    const event = member.name.text
    yield [
      'events.',
      member,
      [],
      'on' + event[0].toUpperCase() + event.slice(1)
    ]
  }
}

/** Has only the exports of other packages, see tests/standalone.test.ts. */
const repeating = new Set(['standalone'])

/** Read every published entry point and its declaration files from the export maps. */
export function publicEntries(base = root) {
  const packages = []
  const entries = []
  const packageRoots = []
  const pkgRoot = path.join(base, 'packages')

  for (const directory of readdirSync(pkgRoot, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue
    const prefix = path.join(pkgRoot, directory.name)
    const manifest = readJson(path.join(prefix, 'package.json'))
    if (manifest.private || repeating.has(directory.name)) continue
    if (
      !manifest.exports ||
      Object.keys(manifest.exports).some(
        (key) => !/^\.(?:\/[\w-]+)*$/.test(key)
      )
    )
      throw new Error('Review the export map for ' + manifest.name)
    packages.push(manifest.name)
    packageRoots.push(path.join(prefix, 'dist') + path.sep)
    for (const [subpath, conditions] of Object.entries(manifest.exports)) {
      const id = manifest.name + subpath.slice(1)
      const targets = [...new Set(publicTargets(conditions))]
      if (targets.some((target) => !target.startsWith('./dist/')))
        throw new Error('Unexpected export target for ' + id)
      const declarations = targets.filter((target) =>
        /\.d\.[cm]?ts$/.test(target)
      )
      if (!declarations.length)
        throw new Error('Missing published declarations for ' + id)
      entries.push({
        id,
        package: manifest.name,
        subpath,
        conditions,
        declarations: declarations.map((target) => path.join(prefix, target))
      })
    }
  }
  return { packages, packageRoots, entries }
}

export function inventory(base = root) {
  const { packages, packageRoots, entries: published } = publicEntries(base)
  // Apps should not use the helpers that our packages share.
  const entries = published.filter(({ id }) => !id.endsWith('/internal'))
  const symbols = []
  const typeOrigins = new Map()

  const program = ts.createProgram(
    entries.flatMap((entry) => entry.declarations),
    {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      skipLibCheck: true,
      strict: true
    }
  )
  const checker = program.getTypeChecker()
  const exported = new Set(
    entries.flatMap((entry) =>
      entry.declarations.flatMap((file) => {
        const source = program.getSourceFile(file)
        const module = source && checker.getSymbolAtLocation(source)
        return module
          ? checker
              .getExportsOfModule(module)
              .map((exposed) =>
                exposed.flags & ts.SymbolFlags.Alias
                  ? checker.getAliasedSymbol(exposed)
                  : exposed
              )
          : []
      })
    )
  )
  const publicMembers = inventoryShapeReader(
    checker,
    base,
    exported,
    packageRoots
  )
  for (const entry of entries) {
    const seen = new Set()
    for (const file of entry.declarations) {
      const source = program.getSourceFile(file)
      if (!source) throw new Error('Run pnpm build first. Missing ' + file)
      const module = checker.getSymbolAtLocation(source)
      if (!module) throw new Error('No module declaration for ' + entry.id)
      for (const exposed of checker.getExportsOfModule(module)) {
        const target =
          exposed.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(exposed)
            : exposed
        // An export tagged @internal still ships, so it stays covered.
        const declarations = target.getDeclarations() ?? []
        if (!declarations.length)
          throw new Error(
            'Review unlocated public symbol ' + entry.id + '#' + exposed.name
          )
        const id = entry.id + '#' + exposed.name
        if (seen.has(id))
          throw new Error('Review duplicated declaration conditions for ' + id)
        seen.add(id)
        const declaration = declarations
          .map((node) => node.getText())
          .join('\n')
        const signature = declarations
          .map((node) => {
            if (
              !ts.isClassDeclaration(node) &&
              !ts.isInterfaceDeclaration(node)
            )
              return node.getText()
            const header = node.getText().split(/\s*\{/u, 1)[0]
            return (
              header +
              ' {\n' +
              node.members
                .filter((member) => !isPrivate(member))
                .map((member) => member.getText())
                .join('\n') +
              '\n}'
            )
          })
          .join('\n')
        const typeOnly = !(target.flags & ts.SymbolFlags.Value)
        if (typeOnly && !typeOrigins.has(target)) typeOrigins.set(target, [])
        const originRows = typeOnly ? typeOrigins.get(target) : undefined
        const addContract = (row) => {
          symbols.push(row)
          originRows?.push(row)
        }
        addContract({
          id,
          entry: entry.id,
          name: exposed.name,
          kind: typeOnly ? 'type' : 'value',
          description: ts.displayPartsToString(
            target.getDocumentationComment(checker)
          ),
          declaration,
          signature: hash(signature),
          locations: declarations.map((node) => location(base, node))
        })
        const members = new Map()
        for (const node of declarations) {
          const shapes =
            id === '@graphspotlight/vue#Graph'
              ? vueComponentMembers(node)
              : publicMembers(node)
          for (const [
            branch,
            member,
            conditions,
            componentProp,
            receiver
          ] of shapes) {
            if (isPrivate(member)) continue
            const name =
              branch + (componentProp ? member.name.text : memberName(member))
            if (!members.has(name))
              members.set(name, {
                lines: [],
                conditions,
                componentProp,
                receiver
              })
            members.get(name).lines.push(member)
          }
        }
        for (const [
          name,
          { lines, conditions, componentProp, receiver }
        ] of members) {
          const declaration = lines.map((node) => node.getText()).join('\n')
          addContract({
            id: id + '.' + name,
            entry: entry.id,
            name: exposed.name + '.' + name,
            kind: 'member',
            category: lines.some(
              (node) =>
                ts.isMethodDeclaration(node) ||
                ts.isMethodSignature(node) ||
                ts.isConstructorDeclaration(node) ||
                ts.isCallSignatureDeclaration(node)
            )
              ? 'method'
              : 'property',
            description: '',
            conditions,
            componentProp,
            receiver,
            declaration,
            signature: hash(declaration),
            locations: lines.map((node) => location(base, node))
          })
          if (lines.length > 1) {
            const selectors = lines.map((node) => {
              const type = node.parameters?.[0]?.type
              return type &&
                ts.isLiteralTypeNode(type) &&
                ts.isStringLiteral(type.literal)
                ? type.literal.text
                : undefined
            })
            if (
              selectors.every(Boolean) &&
              new Set(selectors).size === lines.length
            ) {
              for (const [offset, node] of lines.entries()) {
                const variant = name + '[' + selectors[offset] + ']'
                const declaration = node.getText()
                addContract({
                  id: id + '.' + variant,
                  entry: entry.id,
                  name: exposed.name + '.' + variant,
                  kind: 'member',
                  category: 'method',
                  overload: true,
                  receiver,
                  description: '',
                  declaration,
                  signature: hash(declaration),
                  locations: [location(base, node)]
                })
              }
            }
          }
        }
      }
    }
  }

  for (const rows of typeOrigins.values()) {
    const contracts = new Map()
    for (const row of rows) {
      const identity = JSON.stringify([
        row.kind,
        row.conditions,
        row.overload,
        row.receiver && [row.receiver, row.name.slice(row.name.indexOf('.'))],
        row.signature,
        [...row.locations].sort()
      ])
      if (!contracts.has(identity)) contracts.set(identity, [])
      contracts.get(identity).push(row)
    }
    for (const group of contracts.values()) {
      if (group.length < 2) continue
      const canonical = group.sort(byId)[0].id
      for (const row of group) row.canonical = canonical
    }
  }

  const manifest = readJson(path.join(base, 'examples/manifest.json')).examples
  return {
    packages: packages.sort(),
    entries: entries
      .map(({ id, package: owner, subpath, conditions, declarations }) => ({
        id,
        package: owner,
        subpath,
        conditions,
        declaration: path.relative(base, declarations[0])
      }))
      .sort(byId),
    symbols: symbols.sort(byId),
    demos: manifest,
    standaloneDemos,
    features: [...new Set(manifest.flatMap((demo) => demo.features))].sort()
  }
}
