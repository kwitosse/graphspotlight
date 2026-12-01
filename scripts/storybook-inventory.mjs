import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const catalog = path.join(root, 'apps/storybook')
export const readJson = (filename) => JSON.parse(readFileSync(filename, 'utf8'))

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
          if (!ts.isClassDeclaration(node) && !ts.isInterfaceDeclaration(node))
            continue
          for (const member of node.members) {
            if (isPrivate(member)) continue
            const name = ts.isConstructorDeclaration(member)
              ? 'new'
              : (member.name?.getText() ?? ts.SyntaxKind[member.kind])
            if (!members.has(name)) members.set(name, [])
            members.get(name).push(member)
          }
        }
        for (const [name, lines] of members) {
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
    features: [...new Set(manifest.flatMap((demo) => demo.features))].sort()
  }
}
