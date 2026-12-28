/**
 * Type-checks the code in our Markdown files against the built packages.
 *
 *   pnpm build && node scripts/doc-examples.mjs
 *   node scripts/doc-examples.mjs --installed ../app   # packages from npm
 *
 * Snippets are often fragments. Each one becomes a module that sees what earlier
 * snippets on its page declare, and the names in doc-examples/context.mjs.
 */
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import ts from 'typescript'
import { app, pages, typed } from './doc-examples/context.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

// Generated text, history, and pages that show old code on purpose.
const skipped =
  /^(api\/|\.changeset\/|docs\/api\/reference\/|RELEASE_NOTES\.md)|(^|\/)(CHANGELOG|GUIDE)\.md$/

// Names that TypeScript reports as missing.
const missingName = new Set([2304, 2503, 2552, 2580, 2582, 2686, 18004])
// Names of the browser window that snippets also use for their own values.
const globalNames = new Set(
  'Node document event find focus history name open origin parent screen status stop top'.split(
    ' '
  )
)
const missingModule = 2307
const notAComponent = 2786
const missingExport = new Set([2305, 2614, 2724])

export function markdownFiles() {
  return execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'],
    { cwd: root, encoding: 'utf8' }
  )
    .trim()
    .split('\n')
    .filter((file) => !skipped.test(file) && existsSync(path.join(root, file)))
}

/** Every code block of a page: its language, title, first line and text. */
export function codeBlocks(page, text) {
  return [
    ...text.matchAll(
      /^( *)(`{3,})([a-z]+)\b([^\n]*)\n([\s\S]*?)^\1\2[^\S\n]*$/gm
    )
  ].map((match) => {
    const [, indent, , language, info, code] = match
    return {
      page,
      language,
      title: info.match(/\[([^\]]+)\]/)?.[1],
      line: text.slice(0, match.index).split('\n').length + 1,
      code: code.replace(new RegExp(`^${indent}`, 'gm'), '')
    }
  })
}

/** The TypeScript or JavaScript of a block, or nothing for other languages. */
function script(block) {
  const { language, code, line } = block
  if (/^(tsx?|jsx?|mjs)$/.test(language)) return block
  if (language !== 'vue' && language !== 'svelte') return undefined
  const tag = code.match(/<script([^>]*)>\n([\s\S]*?)<\/script>/)
  return (
    tag && {
      ...block,
      language: /lang="ts"/.test(tag[1]) ? 'ts' : 'js',
      line: line + code.slice(0, tag.index).split('\n').length,
      code: tag[2]
    }
  )
}

function parse(code, extension) {
  return ts.createSourceFile(
    `x${extension}`,
    code,
    ts.ScriptTarget.Latest,
    true
  )
}

const isBroken = (code, extension) =>
  parse(code, extension).parseDiagnostics.length > 0

/** A `return` at the top level is the end of a component. */
function returnsAtTop(node) {
  return (
    ts.isReturnStatement(node) ||
    (!ts.isFunctionLike(node) &&
      !ts.isClassLike(node) &&
      Boolean(ts.forEachChild(node, returnsAtTop)))
  )
}

/** Completes a fragment without moving a line: a body, methods or props. */
function complete(code, extension) {
  // A snippet shows JSX after its constants without a wrapper.
  const plain = code.replace(/^<(?=\w)/gm, ';<')
  const source = parse(plain, extension)
  const inFunction = () => {
    const end = source.statements.filter(ts.isImportDeclaration).at(-1)?.end
    const body = `async function example() {${plain.slice(end ?? 0)}}`
    return plain.slice(0, end ?? 0) + (end ? ';' : '') + body
  }
  if (source.parseDiagnostics.length === 0)
    return returnsAtTop(source) ? inFunction() : plain
  const [imports] = code.match(/^(import [^']*'[^']*'\s*)*/)
  const rest = code.slice(imports.length)
  return (
    [
      `const example = {${rest}}`,
      `class Example {${rest}}`,
      `const example = <Graph graph={graph} ${rest}/>`
    ]
      .map((candidate) => imports + candidate)
      .find((candidate) => !isBroken(candidate, extension)) ?? plain
  )
}

/** Names that later snippets on the page can use, and which of them are types. */
function declaredNames(code, extension) {
  const names = new Map()
  const add = (name, kind) => {
    if (!name) return
    if (ts.isIdentifier(name)) names.set(name.text, kind)
    else for (const element of name.elements) add(element.name, kind)
  }
  for (const statement of parse(code, extension).statements) {
    if (ts.isVariableStatement(statement))
      for (const item of statement.declarationList.declarations)
        add(item.name, 'value')
    else if (ts.isFunctionDeclaration(statement)) add(statement.name, 'value')
    else if (
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isClassDeclaration(statement)
    )
      add(statement.name, 'import')
    else if (ts.isImportDeclaration(statement) && statement.importClause) {
      const { name, namedBindings } = statement.importClause
      add(name, 'import')
      if (namedBindings && ts.isNamespaceImport(namedBindings))
        add(namedBindings.name, 'import')
      else
        for (const item of namedBindings?.elements ?? [])
          add(item.name, 'import')
    }
  }
  return names
}

/** `./dist/index.d.ts` for each entry point of our packages. */
function workspacePaths() {
  const paths = {}
  for (const name of readdirSync(path.join(root, 'packages'))) {
    const folder = path.join(root, 'packages', name)
    if (!existsSync(path.join(folder, 'package.json'))) continue
    const manifest = JSON.parse(
      readFileSync(path.join(folder, 'package.json'), 'utf8')
    )
    for (const [entry, target] of Object.entries(manifest.exports ?? {}))
      if (target.types)
        paths[path.posix.join(manifest.name, entry)] = [
          path.join(folder, target.types)
        ]
  }
  return paths
}

/**
 * Checks blocks from `codeBlocks` and returns one line per problem.
 * `installed` is an app with our packages from npm in its node_modules.
 */
export function checkExamples(blocks, { installed } = {}) {
  const base = installed ? path.resolve(installed) : root
  const paths = workspacePaths()
  const options = {
    strict: true,
    // Fragments leave out parameter types that their surroundings give.
    noImplicitAny: false,
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    experimentalDecorators: true,
    resolveJsonModule: true,
    target: ts.ScriptTarget.ES2024,
    lib: ['lib.es2024.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    moduleDetection: ts.ModuleDetectionKind.Force,
    jsx: ts.JsxEmit.ReactJSX,
    // Vite's types know `import.meta.hot`, as in the apps that we show.
    types: ['node', path.join(root, 'node_modules/vite/client')],
    typeRoots: [path.join(base, 'node_modules/@types')],
    ...(installed ? {} : { paths })
  }

  const files = new Map()
  const folder = path.join(base, 'doc-examples')
  const snippets = blocks.flatMap((block, index) => {
    const found = script(block)
    if (!found) return []
    const extension = /x$/.test(found.language) ? '.tsx' : '.ts'
    const module = `example-${index}`
    const code = complete(found.code, extension)
    return {
      ...found,
      // JavaScript is only checked for syntax and imports.
      typed: found.language.startsWith('ts'),
      module,
      file: path.join(folder, module + extension),
      code,
      names: declaredNames(code, extension)
    }
  })
  for (const { file, code, names } of snippets) {
    const own = parse(code, path.extname(file)).statements.flatMap((node) =>
      ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export
        ? [...declaredNames(node.getText(), path.extname(file)).keys()]
        : []
    )
    const exported = [...names.keys()].filter((name) => !own.includes(name))
    files.set(file, `${code}\nexport { ${exported.join(', ')} }\n`)
  }

  // Loads every entry point, also those that no snippet imports.
  const entries = path.join(folder, 'entries.ts')
  const names = Object.keys(paths).filter((name) => !name.endsWith('/internal'))
  files.set(
    entries,
    names.map((name, at) => `export * as p${at} from '${name}'\n`).join('')
  )

  const host = ts.createCompilerHost(options)
  const { directoryExists, fileExists, readFile, getSourceFile } = host
  const parsed = new Map()
  host.getCurrentDirectory = () => base
  host.directoryExists = (name) => name === folder || directoryExists(name)
  host.fileExists = (file) => files.has(file) || fileExists(file)
  host.readFile = (file) => files.get(file) ?? readFile(file)
  host.getSourceFile = (file, ...rest) => {
    if (files.has(file))
      return ts.createSourceFile(
        file,
        files.get(file),
        ts.ScriptTarget.ES2024,
        true
      )
    if (!parsed.has(file)) parsed.set(file, getSourceFile(file, ...rest))
    return parsed.get(file)
  }
  let program
  const diagnose = () => {
    program = ts.createProgram(
      [entries, ...snippets.map(({ file }) => file)],
      options,
      host,
      program
    )
    return snippets.map(({ file }) => {
      const source = program.getSourceFile(file)
      return [
        ...program.getSyntacticDiagnostics(source),
        ...program.getSemanticDiagnostics(source)
      ].map(({ code, start, messageText }) => ({
        code,
        line: source.getLineAndCharacterOfPosition(start).line,
        text: ts.flattenDiagnosticMessageText(messageText, ' ')
      }))
    })
  }

  // First find the names each snippet leaves out, then supply them.
  const problems = []
  const report = ({ page, line }, offset, text) =>
    problems.push(`${page}:${line + offset} ${text}`)
  const first = diagnose()
  const exportsOf = packageExports(program, entries, names)
  snippets.forEach((snippet, index) => {
    const { page, code, names, file } = snippet
    const earlier = snippets.slice(0, index).filter((one) => one.page === page)
    const context = { ...typed, ...pages[page] }
    // Types of the app, such as `Service` or `Node<Data>`.
    const types = Object.entries(context).filter(
      ([name]) => /^[A-Z]/.test(name) && !names.has(name)
    )
    const typeNames = types.map(([name]) => name.split('<', 1)[0])
    const missing = new Map(
      first[index]
        .filter(({ code }) => missingName.has(code))
        .map(({ text, line }) => [text.match(/'([^']+)'/)[1], line])
    )
    // `name`, `history` and others also exist in every browser window.
    const used = new Set(code.match(/(?<![.\w'"-])[A-Za-z_]\w*\b(?!:)/g))
    for (const name of [
      ...earlier.flatMap(({ names }) => [...names.keys()]),
      ...Object.keys(context)
    ])
      if (used.has(name) && !names.has(name) && !missing.has(name))
        if (globalNames.has(name)) missing.set(name, 0)

    let before = types.map(([name, type]) => `type ${name} = ${type};`).join('')
    for (const [name, line] of missing) {
      if (typeNames.includes(name)) continue
      const source = earlier.findLast(({ names }) => names.has(name))
      if (pages[page]?.[name] || (!source && Object.hasOwn(context, name)))
        before += `declare let ${name}: ${context[name]};`
      else if (source)
        before +=
          source.names.get(name) === 'import'
            ? `import { ${name} } from './${source.module}';`
            : `declare let ${name}: typeof import('./${source.module}').${name};`
      else {
        before += `declare let ${name}: any;`
        if (exportsOf.has(name)) {
          // Markup alone, and an excerpt in a post, is not a file to copy.
          if (
            !/^(;?<|const example = <)/.test(code.trim()) &&
            !page.startsWith('blog/')
          )
            report(
              snippet,
              line,
              `needs an import: ${name} from '${exportsOf.get(name)}'`
            )
          before = before.replace(
            `declare let ${name}: any;`,
            `import { ${name} } from '${exportsOf.get(name)}';`
          )
        } else if (!app.includes(name))
          report(
            snippet,
            line,
            `${name} is unknown. Declare it on the page or in scripts/doc-examples/context.mjs`
          )
      }
    }
    files.set(file, before + files.get(file))
  })

  diagnose().forEach((found, index) => {
    const snippet = snippets[index]
    for (const { code, line, text } of found) {
      // Files of the reader's app, and optional libraries we do not install.
      // The MCP server ships no types.
      if (code === missingModule && !/'@graphspotlight\/(?!mcp)/.test(text))
        continue
      // Server components are async. The React 18 types here do not know them.
      if (code === notAComponent && text.includes("'() => Promise<Element>'"))
        continue
      const always =
        code < 2000 || code === missingModule || missingExport.has(code)
      if (snippet.typed || always) report(snippet, line, text)
    }
    for (const { line, text } of deprecated(program, snippet.file))
      report(snippet, line, text)
  })
  return problems
}

/** Where each name of our packages comes from. Basic packages come first. */
function packageExports(program, file, entries) {
  const order = ['core', 'engine', 'renderer', 'interactions', 'layouts']
  const rank = (entry) => {
    const index = order.indexOf(entry.split('/')[1])
    return index === -1 ? order.length : index
  }
  const checker = program.getTypeChecker()
  const all = checker.getExportsOfModule(
    checker.getSymbolAtLocation(program.getSourceFile(file))
  )
  const found = new Map()
  for (const entry of entries.toSorted((a, b) => rank(a) - rank(b))) {
    const symbol = all.find(({ name }) => name === `p${entries.indexOf(entry)}`)
    const target = checker.getAliasedSymbol(symbol)
    for (const { name } of checker.getExportsOfModule(target))
      if (!found.has(name)) found.set(name, entry)
  }
  return found
}

/** Uses of names that our packages mark as deprecated. */
function deprecated(program, file) {
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(file)
  const found = new Map()
  // The tag can be on the declaration or on one of the exports on the way to it.
  const tagOf = (start) => {
    for (let symbol = start; symbol;) {
      for (const declaration of symbol.declarations ?? []) {
        const { fileName } = declaration.getSourceFile()
        if (!/[\\/](@graphspotlight|packages)[\\/]/.test(fileName)) continue
        const tag =
          ts.getJSDocDeprecatedTag(declaration) ??
          (ts.isExportSpecifier(declaration)
            ? ts.getJSDocDeprecatedTag(declaration.parent.parent)
            : undefined)
        if (tag) return tag
      }
      symbol =
        symbol.flags & ts.SymbolFlags.Alias
          ? checker.getImmediateAliasedSymbol(symbol)
          : undefined
    }
  }
  const visit = (node) => {
    if (ts.isIdentifier(node) && !found.has(node.text)) {
      const tag = tagOf(checker.getSymbolAtLocation(node))
      if (tag)
        found.set(node.text, {
          line: source.getLineAndCharacterOfPosition(node.getStart()).line,
          text: `${node.text} is deprecated. ${ts.getTextOfJSDocComment(tag.comment) ?? ''}`
        })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found.values()
}

/** Commands of this repository and package names that do not exist. */
export function checkCommands(blocks) {
  const { scripts } = JSON.parse(
    readFileSync(path.join(root, 'package.json'), 'utf8')
  )
  const packages = new Set([
    ...Object.keys(workspacePaths()),
    '@graphspotlight/mcp'
  ])
  // pnpm's own commands.
  const builtIn = new Set('add dlx exec install pack run test'.split(' '))
  const problems = []
  for (const { page, language, line, code } of blocks) {
    if (!/^(sh|bash)$/.test(language)) continue
    // After `cd`, and in a tutorial, commands belong to another project.
    let here = !page.startsWith('blog/')
    code.split('\n').forEach((text, offset) => {
      const at = `${page}:${line + offset}`
      if (/^cd /.test(text)) here = false
      if (here)
        for (const [, name] of text.matchAll(/(?:^|&& )pnpm ([a-z][\w:-]*)/g))
          if (!scripts[name] && !builtIn.has(name))
            problems.push(`${at} pnpm ${name} is not a script`)
      for (const [, file] of text.matchAll(
        /\bnode ((?:scripts|release)\/\S+)/g
      ))
        if (here && !existsSync(path.join(root, file)))
          problems.push(`${at} ${file} does not exist`)
      for (const [name] of text.matchAll(/@graphspotlight\/[a-z][a-z\d-]*/g))
        if (!packages.has(name)) problems.push(`${at} ${name} is not a package`)
    })
  }
  return problems
}

/** All blocks except those that `tests/blog-tutorials.test.ts` compares. */
export function repositoryBlocks() {
  return markdownFiles().flatMap((page) => {
    const slug = page.match(/^blog\/posts\/(.+)\.md$/)?.[1]
    return codeBlocks(page, readFileSync(path.join(root, page), 'utf8')).filter(
      ({ title }) =>
        !slug ||
        !title ||
        !existsSync(path.join(root, 'blog/tutorials', slug, title))
    )
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [flag, installed] = process.argv.slice(2)
  if (flag !== undefined && (flag !== '--installed' || !installed))
    throw new Error('Usage: node scripts/doc-examples.mjs [--installed <app>]')
  const blocks = repositoryBlocks()
  const problems = [
    ...checkExamples(blocks, { installed }),
    ...checkCommands(blocks)
  ]
  for (const problem of problems) console.error(problem)
  console.log(`${blocks.length} code blocks, ${problems.length} problems`)
  if (problems.length > 0) process.exitCode = 1
}
