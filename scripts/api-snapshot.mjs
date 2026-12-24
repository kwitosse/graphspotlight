import { error, log } from 'node:console'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { publicEntries, root } from './storybook-inventory.mjs'

const directory = path.join(root, 'api')
const extension = '.api.md'
const stabilityTags = ['internal', 'hidden', 'experimental', 'deprecated']
const printer = ts.createPrinter({
  newLine: ts.NewLineKind.LineFeed,
  removeComments: true
})
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function tagsOf(nodes) {
  const present = new Set(
    nodes.flatMap(ts.getJSDocTags).map((tag) => tag.tagName.text)
  )
  return stabilityTags.filter((tag) => present.has(tag)).map((tag) => '@' + tag)
}

/** The `@packageDocumentation` comment holds the level of a whole entry point. */
function entryTags(source) {
  const comment = ts
    .getLeadingCommentRanges(source.text, 0)
    ?.map(({ pos, end }) => source.text.slice(pos, end))
    .find((text) => text.includes('@packageDocumentation'))
  return stabilityTags
    .map((tag) => '@' + tag)
    .filter((tag) => comment?.includes(tag))
}

// Private and protected members are not part of the reviewed contract.
const isHidden = (member) =>
  (member.name !== undefined && ts.isPrivateIdentifier(member.name)) ||
  (ts.getCombinedModifierFlags(member) &
    (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) !==
    0

const hasMembers = (node) =>
  ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)

const text = (node, source) =>
  printer.printNode(ts.EmitHint.Unspecified, node, source)

/**
 * The compiler orders the members of an inferred union or object type by when it
 * first met them, which differs between builds. Sort them all. Overloads share a
 * name and keep their order.
 */
function sortTypes(node, source) {
  const last = (type) => /^(?:null|undefined)$/.test(text(type, source))
  const { transformed } = ts.transform(node, [
    (context) => (top) => {
      const visit = (child) => {
        const next = ts.visitEachChild(child, visit, context)
        if (ts.isTypeLiteralNode(next)) {
          const name = (member) =>
            member.name ? text(member.name, source) : ''
          return ts.factory.updateTypeLiteralNode(
            next,
            ts.factory.createNodeArray(
              [...next.members].sort((a, b) => compare(name(a), name(b)))
            )
          )
        }
        if (!ts.isUnionTypeNode(next)) return next
        const types = [...next.types].sort(
          (a, b) =>
            last(a) - last(b) || compare(text(a, source), text(b, source))
        )
        return ts.factory.updateUnionTypeNode(
          next,
          ts.factory.createNodeArray(types)
        )
      }
      return ts.visitNode(top, visit)
    }
  ])
  return transformed[0]
}

const print = (node, source = node.getSourceFile()) =>
  text(sortTypes(node, source), source)
    .replace(/^export (?:default )?/, '')
    .replace(/^declare /, '')

function signature(node) {
  if (ts.isVariableDeclaration(node)) return 'const ' + print(node) + ';'
  if (!hasMembers(node)) return print(node)
  const update = ts.isClassDeclaration(node)
    ? ts.factory.updateClassDeclaration
    : ts.factory.updateInterfaceDeclaration
  const shell = print(
    update(
      node,
      undefined,
      node.name,
      node.typeParameters,
      node.heritageClauses,
      []
    ),
    node.getSourceFile()
  ).replace(/\s*\}$/, '')
  const members = node.members
    .filter((member) => !isHidden(member))
    .map((member) => {
      const tags = tagsOf([member])
      const code =
        (tags.length ? '// ' + tags.join(' ') + '\n' : '') + print(member)
      return code.replace(/^/gm, '    ')
    })
  return [shell, ...members, '}'].join('\n')
}

/** Declarations of our packages that a signature mentions, exported or not. */
function references(checker, packageRoots, node) {
  const found = new Set()
  const visit = (child) => {
    if (child.parent === node && hasMembers(node) && isHidden(child)) return
    if (ts.isIdentifier(child)) {
      const symbol = checker.getSymbolAtLocation(child)
      const target =
        symbol && symbol.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(symbol)
          : symbol
      const owned = target?.declarations?.every((declaration) => {
        const statement = ts.isVariableDeclaration(declaration)
          ? declaration.parent.parent
          : declaration
        return (
          ts.isSourceFile(statement.parent ?? statement) &&
          !ts.isSourceFile(statement) &&
          packageRoots.some((prefix) =>
            declaration.getSourceFile().fileName.startsWith(prefix)
          )
        )
      })
      if (owned) found.add(target)
    }
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

/** One readable Markdown snapshot per published entry point, keyed by file name. */
export function createSnapshots(base = root) {
  const { entries, packageRoots } = publicEntries(base)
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
  const resolve = (symbol) =>
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol
  const modules = entries.map((entry) => {
    const sources = entry.declarations.map((file) => {
      const source = program.getSourceFile(file)
      if (!source) throw new Error('Run pnpm build first. Missing ' + file)
      return source
    })
    return {
      id: entry.id,
      tags: entryTags(sources[0]),
      exports: sources.flatMap((source) =>
        checker.getExportsOfModule(checker.getSymbolAtLocation(source))
      )
    }
  })
  const exported = new Set(
    modules.flatMap(({ exports }) => exports.map(resolve))
  )

  return new Map(
    modules.map(({ id, tags, exports }) => {
      const describe = (name, symbol, aliases = []) => {
        const declarations = symbol.declarations ?? []
        if (!declarations.length)
          throw new Error('No declaration for ' + id + '#' + name)
        return [
          ['//', name, ...tagsOf([...declarations, ...aliases])].join(' '),
          ...declarations.map(signature)
        ].join('\n')
      }
      const support = new Set()
      const queue = exports.map(resolve)
      for (const symbol of queue)
        for (const node of symbol.declarations ?? [])
          for (const target of references(checker, packageRoots, node)) {
            if (exported.has(target) || support.has(target)) continue
            support.add(target)
            queue.push(target)
          }
      const section = (title, blocks) =>
        blocks.length
          ? [title, '```ts\n' + blocks.sort(compare).join('\n\n') + '\n```']
          : []
      const content = [
        '# ' + id,
        'Generated by `pnpm api:update` from the built declarations. Do not edit.',
        ...(tags.length ? ['Entry point: ' + tags.join(' ')] : []),
        ...section(
          '## Exports',
          exports.map((symbol) =>
            describe(symbol.name, resolve(symbol), symbol.declarations)
          )
        ),
        ...section(
          '## Used by the exports, but not exported',
          [...support].map((symbol) => describe(symbol.name, symbol))
        )
      ].join('\n\n')
      const file = id.replace(/^@[^/]+\//, '').replaceAll('/', '.') + extension
      return [file, content + '\n']
    })
  )
}

function parse(content) {
  const blocks = new Map()
  for (const [index, section] of content.split('\n## ').entries()) {
    if (index === 0) {
      blocks.set('entry point', section.trim())
      continue
    }
    const unexported = section.startsWith('Used by') ? ' (not exported)' : ''
    const [, code = ''] = section.split('```')
    for (const block of code.replace(/^ts\n/, '').trimEnd().split('\n\n')) {
      const [, name] = /^\/\/ (\S+)/.exec(block) ?? []
      // Merged and same-named private declarations stay one reviewed item.
      const key = name + unexported
      blocks.set(key, (blocks.has(key) ? blocks.get(key) + '\n' : '') + block)
    }
  }
  return blocks
}

/** Name every added, removed and changed export between two snapshots. */
export function compareSnapshots(before, after) {
  const report = []
  for (const file of [...new Set([...before.keys(), ...after.keys()])].sort(
    compare
  )) {
    if (before.get(file) === after.get(file)) continue
    const old = parse(before.get(file) ?? '')
    const now = parse(after.get(file) ?? '')
    const lines = []
    if (!before.has(file)) lines.push('  new entry point')
    if (!after.has(file)) lines.push('  removed entry point')
    const names = (from, other) =>
      [...from.keys()].filter(
        (name) => name !== 'entry point' && !other.has(name)
      )
    for (const name of names(old, now)) lines.push('  removed: ' + name)
    for (const name of names(now, old)) lines.push('  added:   ' + name)
    for (const [name, block] of now) {
      if (!before.has(file) || !old.has(name) || old.get(name) === block)
        continue
      const [left, right] = [old.get(name).split('\n'), block.split('\n')]
      lines.push(
        '  changed: ' + name,
        ...left
          .filter((line) => !right.includes(line))
          .map((l) => '    - ' + l),
        ...right.filter((line) => !left.includes(line)).map((l) => '    + ' + l)
      )
    }
    if (!lines.length) lines.push('  the file was edited by hand')
    report.push([file, ...lines].join('\n'))
  }
  return report
}

function readSnapshots() {
  if (!existsSync(directory)) return new Map()
  return new Map(
    readdirSync(directory)
      .filter((file) => file.endsWith(extension))
      .map((file) => [file, readFileSync(path.join(directory, file), 'utf8')])
  )
}

function run() {
  const committed = readSnapshots()
  const current = createSnapshots()
  const report = compareSnapshots(committed, current)
  if (process.argv.includes('--check')) {
    if (report.length) {
      error(
        [
          'The public API differs from the reviewed snapshot in api/.',
          ...report,
          'Not intended? Restore the export, or run `pnpm build` if dist/ is old.\n' +
            'Intended? Run `pnpm api:update` and commit api/. A removed or changed\n' +
            'export may be breaking: see docs/versioning.md.'
        ].join('\n\n')
      )
      process.exitCode = 1
      return
    }
    log('The public API matches ' + current.size + ' reviewed snapshots.')
    return
  }
  mkdirSync(directory, { recursive: true })
  for (const file of committed.keys())
    if (!current.has(file)) rmSync(path.join(directory, file))
  for (const [file, content] of current)
    writeFileSync(path.join(directory, file), content)
  log(report.length ? report.join('\n\n') : 'The public API did not change.')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) run()
