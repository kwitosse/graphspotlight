import { writeFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import type { Import } from '../src/graph.ts'

const [tsconfig = 'tsconfig.json', output = 'src/graph.json'] =
  process.argv.slice(2)
const root = path.dirname(path.resolve(tsconfig))

// Compile the project as configured, but only into memory.
const config = ts.getParsedCommandLineOfConfigFile(
  path.resolve(tsconfig),
  {
    noEmit: false,
    noEmitOnError: false,
    emitDeclarationOnly: false,
    outDir: '/unused'
  },
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: ({ messageText }) => {
      throw new Error(ts.flattenDiagnosticMessageText(messageText, '\n'))
    }
  }
)
if (!config?.fileNames.length) throw new Error(`${tsconfig} lists no files.`)
const program = ts.createProgram(config.fileNames, config.options)

const files = program
  .getSourceFiles()
  .filter(
    (file) =>
      /\.[cm]?[jt]sx?$/.test(file.fileName) &&
      !file.isDeclarationFile &&
      !program.isSourceFileFromExternalLibrary(file)
  )
const shortName = new Map(
  files.map(({ fileName }) => [
    fileName,
    path.relative(root, fileName).replaceAll('\\', '/')
  ])
)

/** Every module named in an import, a re-export, import() or require(). */
function modulesIn(file: ts.SourceFile): string[] {
  const names: string[] = []
  function visit(node: ts.Node) {
    let name: ts.Node | undefined
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      name = node.moduleSpecifier
    else if (ts.isExternalModuleReference(node))
      name = node.expression // import x = require('./y')
    else if (ts.isImportTypeNode(node))
      name = ts.isLiteralTypeNode(node.argument)
        ? node.argument.literal
        : undefined
    else if (
      ts.isCallExpression(node) &&
      /^(import|_*require)$/.test(node.expression.getText(file))
    )
      name = node.arguments[0]
    if (name && ts.isStringLiteralLike(name)) names.push(name.text)
    ts.forEachChild(node, visit)
  }
  visit(file)
  return names
}

const imports = new Map<string, Import>()
for (const file of files) {
  let atRuntime = new Set<string>()
  const { emitSkipped } = program.emit(file, (name, text) => {
    if (!/\.[cm]?jsx?$/.test(name)) return
    const javascript = ts.createSourceFile(name, text, ts.ScriptTarget.Latest)
    atRuntime = new Set(modulesIn(javascript))
  })
  if (emitSkipped) throw new Error(`Cannot compile ${file.fileName}.`)

  for (const module of modulesIn(file)) {
    const { resolvedModule } = ts.resolveModuleName(
      module,
      file.fileName,
      config.options,
      ts.sys,
      undefined,
      undefined,
      file.impliedNodeFormat
    )
    const from = shortName.get(file.fileName)
    const to = shortName.get(resolvedModule?.resolvedFileName ?? '')
    if (!from || !to) continue // A package, or a file outside the project.
    const id = `${from} ${to}`
    const typeOnly =
      !atRuntime.has(module) && imports.get(id)?.typeOnly !== false
    imports.set(id, { from, to, typeOnly })
  }
}

const graph = {
  files: [...shortName.values()].sort(),
  imports: [...imports.values()]
}
writeFileSync(output, JSON.stringify(graph))
console.log(`${files.length} files, ${imports.size} imports`)
