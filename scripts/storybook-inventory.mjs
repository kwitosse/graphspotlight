import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const catalog = path.join(root, 'apps/storybook')
export const readJson = (filename) => JSON.parse(readFileSync(filename, 'utf8'))

const standaloneDemos = [
  {
    id: 'angular-basic',
    title: 'Angular binding lifecycle',
    section: 'angular',
    task: 'integration',
    description:
      'Inspect bound inputs, observe graph and viewport events, and recover from an invalid update in the Angular graph component.',
    prompt:
      'Inspect the inputs, select a node, add a service, then submit and recover from an invalid update.',
    previewPath: '../angular/basic/index.html',
    sourcePath: 'examples/angular/basic/src/main.ts',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['angular binding', 'lifecycle']
  },
  {
    id: 'svelte-basic',
    title: 'Svelte binding lifecycle',
    section: 'svelte',
    task: 'integration',
    description:
      'Change controlled selection in the published Svelte graph component.',
    prompt:
      'Select a node, add a service, then remount and check the new graph.',
    previewPath: '../svelte/basic/index.html',
    sourcePath: 'examples/svelte/basic/src/App.svelte',
    guidePath: '/docs/concepts/svelte-angular.html',
    features: ['svelte binding', 'lifecycle']
  },
  {
    id: 'vanilla-edge-editing',
    title: 'Edit network connections and ports',
    section: 'vanilla',
    task: 'edit',
    description:
      'Edit connections, move and resize nodes, and record reversible changes in the live network diagram.',
    prompt:
      'Turn on editing and place a switch from the palette. Undo the addition and inspect the connections.',
    previewPath: '../vanilla/edge-editing/index.html',
    sourcePath: 'examples/vanilla/edge-editing/src/main.ts',
    guidePath: '/docs/guides/editing.html',
    features: ['ports', 'connection editing', 'undo and redo']
  }
]

function publicTargets(exports) {
  if (typeof exports === 'string') return [exports]
  if (Array.isArray(exports)) return exports.flatMap(publicTargets)
  return Object.values(exports).flatMap(publicTargets)
}

const hash = (value) => createHash('sha256').update(value).digest('hex')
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
  if (ts.isParenthesizedTypeNode(node)) return unwrapShape(node.type)
  if (
    ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    node.typeName.text === 'Readonly' &&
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

function* aliasMembers(node, branch = '', conditions = []) {
  const shape = unwrapShape(node)
  if (ts.isTypeLiteralNode(shape)) {
    for (const member of shape.members) yield [branch, member, conditions]
  } else if (ts.isIntersectionTypeNode(shape)) {
    for (const type of shape.types)
      yield* aliasMembers(type, branch, conditions)
  } else if (ts.isUnionTypeNode(shape)) {
    for (const [index, type] of shape.types.entries()) {
      const variants = literalDiscriminants(type, shape.types)
      if (!variants.length)
        yield* aliasMembers(
          type,
          branch + '[variant=' + (index + 1) + '].',
          conditions
        )
      for (const variant of variants) {
        const id = '[' + variant.name + '=' + variant.value + '].'
        const narrowed =
          variants.length > 1 ? [...conditions, variant] : conditions
        yield* aliasMembers(type, branch + id, narrowed)
      }
    }
  }
}

function* publicMembers(declaration) {
  if (ts.isTypeAliasDeclaration(declaration)) {
    yield* aliasMembers(declaration.type)
  } else if (
    ts.isClassDeclaration(declaration) ||
    ts.isInterfaceDeclaration(declaration)
  ) {
    for (const member of declaration.members) yield ['', member, []]
  }
}

export function inventory(base = root) {
  const packages = []
  const entries = []
  const symbols = []
  const typeOrigins = new Map()
  const pkgRoot = path.join(base, 'packages')

  for (const directory of readdirSync(pkgRoot, { withFileTypes: true })) {
    if (!directory.isDirectory()) continue
    const prefix = path.join(pkgRoot, directory.name)
    const manifest = readJson(path.join(prefix, 'package.json'))
    if (manifest.private) continue
    if (
      !manifest.exports ||
      Object.keys(manifest.exports).some(
        (key) => !/^\.(?:\/[\w-]+)*$/.test(key)
      )
    )
      throw new Error('Review the export map for ' + manifest.name)
    packages.push(manifest.name)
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
        const declarations =
          target.getDeclarations()?.filter((node) => !isPrivate(node)) ?? []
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
          for (const [branch, member, conditions] of publicMembers(node)) {
            if (isPrivate(member)) continue
            const name =
              branch +
              (ts.isConstructorDeclaration(member)
                ? 'new'
                : (member.name?.getText() ?? ts.SyntaxKind[member.kind]))
            if (!members.has(name)) members.set(name, { lines: [], conditions })
            members.get(name).lines.push(member)
          }
        }
        for (const [name, { lines, conditions }] of members) {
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
            declaration,
            signature: hash(declaration),
            locations: lines.map((node) => location(base, node))
          })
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
