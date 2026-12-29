import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const packagesDirectory = fileURLToPath(new URL('../packages', import.meta.url))
const SCOPE = '@graphspotlight/'

/** What the packages below everything else may use. */
const FOUNDATION: Readonly<Record<string, readonly string[]>> = {
  core: [],
  layouts: ['core'],
  renderer: ['core'],
  interactions: ['core', 'renderer'],
  engine: ['core', 'layouts', 'renderer']
}

const FRAMEWORKS = /^(react|react-dom|vue|svelte|@angular\/.+)(\/|$)/
/** The only places that may know a framework. */
const BINDINGS = /^(react|vue|svelte|angular)\/|^spatial\/react\.ts$/

/**
 * Files that import each other in a circle, so none of them can be read or
 * loaded alone. Take files off this list, and do not add any: move what both
 * sides need into a file of its own instead.
 */
const KNOWN_CIRCLES: readonly (readonly string[])[] = [
  [
    'engine/covered-areas.ts',
    'engine/edge-group-ends.ts',
    'engine/engine-camera.ts',
    'engine/engine-layout-artifacts.ts',
    'engine/engine-layout.ts',
    'engine/engine-lifecycle.ts',
    'engine/engine-position-work.ts',
    'engine/engine-render-snapshot.ts',
    'engine/engine-rendering.ts',
    'engine/engine-view.ts',
    'engine/group-layer.ts',
    'engine/layout-groups.ts',
    'engine/layout-transition.ts',
    'engine/node-size.ts',
    'engine/pins.ts'
  ],
  ['engine/group-index.ts', 'engine/grouped-view.ts']
]

interface Manifest {
  readonly dependencies?: Readonly<Record<string, string>>
  readonly peerDependencies?: Readonly<Record<string, string>>
  readonly exports: Readonly<Record<string, unknown>>
}

interface Import {
  readonly from: string
  /** Types only, or on demand: nothing loads together with the file. */
  readonly isDeferred: boolean
}

const packages = readdirSync(packagesDirectory)
const manifests = new Map(
  packages.map((name) => [
    name,
    JSON.parse(
      readFileSync(path.join(packagesDirectory, name, 'package.json'), 'utf8')
    ) as Manifest
  ])
)

/** The script of a file. Svelte files keep theirs in a tag. */
function readScript(file: string): string {
  const text = readFileSync(file, 'utf8')
  if (!file.endsWith('.svelte')) return text
  return [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .join('\n')
}

function readImports(file: string): Import[] {
  const source = ts.createSourceFile(
    file,
    readScript(file),
    ts.ScriptTarget.Latest
  )
  const imports: Import[] = []
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      imports.push({
        from: node.moduleSpecifier.text,
        isDeferred: ts.isExportDeclaration(node)
          ? node.isTypeOnly
          : node.importClause?.isTypeOnly === true
      })
    else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteral(node.arguments[0])
    )
      imports.push({ from: node.arguments[0].text, isDeferred: true })
    ts.forEachChild(node, visit)
  }
  visit(source)
  return imports
}

/** The imports of each source file, named like `engine/pins.ts`. */
const files = new Map<string, readonly Import[]>()
for (const name of packages) {
  const directory = path.join(packagesDirectory, name, 'src')
  for (const file of readdirSync(directory, {
    recursive: true,
    encoding: 'utf8'
  }))
    if (/\.(ts|tsx|svelte)$/.test(file))
      files.set(
        path.posix.join(name, file.split(path.sep).join('/')),
        readImports(path.join(directory, file))
      )
}

const packageOf = (file: string) => file.slice(0, file.indexOf('/'))

/** The other packages that each package imports from, with the entry point. */
const used = new Map(packages.map((name) => [name, new Set<string>()]))
for (const [file, imports] of files)
  for (const { from } of imports)
    if (from.startsWith(SCOPE))
      used.get(packageOf(file))!.add(from.slice(SCOPE.length))

/** The parts of a graph in which every item reaches every other one. */
function findCircles(
  graph: ReadonlyMap<string, ReadonlySet<string>>
): string[][] {
  const reached = new Map<string, Set<string>>()
  for (const start of graph.keys()) {
    const seen = new Set<string>()
    const open = [...graph.get(start)!]
    for (let item = open.pop(); item !== undefined; item = open.pop()) {
      if (seen.has(item)) continue
      seen.add(item)
      open.push(...(graph.get(item) ?? []))
    }
    reached.set(start, seen)
  }
  const circles = new Map<string, string[]>()
  for (const [item, seen] of reached) {
    if (!seen.has(item)) continue
    const circle = [...seen].filter((other) => reached.get(other)?.has(item))
    circles.set(circle.sort().join(), circle)
  }
  return [...circles.values()]
}

describe('packages', () => {
  it('found the source files', () => {
    expect(files.size).toBeGreaterThan(500)
    expect(files.get('engine/pins.ts')?.length).toBeGreaterThan(3)
    expect(files.get('svelte/Graph.svelte')?.length).toBeGreaterThan(3)
  })

  it.each(Object.entries(FOUNDATION))('%s uses only %j', (name, allowed) => {
    const names = [...used.get(name)!].map((entry) => entry.split('/')[0])
    expect(names.filter((other) => !allowed.includes(other))).toEqual([])
  })

  it.each(packages)('%s declares what it imports', (name) => {
    const { dependencies, peerDependencies } = manifests.get(name)!
    const missing = [...used.get(name)!].filter((entry) => {
      const [other, ...rest] = entry.split('/')
      const subpath = rest.length === 0 ? '.' : `./${rest.join('/')}`
      return (
        !{ ...dependencies, ...peerDependencies }[SCOPE + other] ||
        manifests.get(other)?.exports[subpath] === undefined
      )
    })
    expect(missing).toEqual([])
  })

  it('do not depend on each other in a circle', () => {
    const graph = new Map(
      [...manifests].map(([name, { dependencies, peerDependencies }]) => [
        name,
        new Set(
          Object.keys({ ...dependencies, ...peerDependencies })
            .filter((other) => other.startsWith(SCOPE))
            .map((other) => other.slice(SCOPE.length))
        )
      ])
    )
    expect(findCircles(graph)).toEqual([])
  })

  it('leave frameworks to the bindings', () => {
    const wrong = [...files].flatMap(([file, imports]) =>
      BINDINGS.test(file)
        ? []
        : imports
            .filter(({ from }) => FRAMEWORKS.test(from))
            .map(({ from }) => `${file} imports ${from}`)
    )
    expect(wrong).toEqual([])
  })
})

it('no new files import each other in a circle', () => {
  const graph = new Map(
    [...files].map(([file, imports]) => [
      file,
      new Set(
        imports
          .filter(({ from, isDeferred }) => !isDeferred && from.startsWith('.'))
          .map(({ from }) => path.posix.join(path.posix.dirname(file), from))
          .map((target) =>
            files.has(target) ? target : target.replace(/\.js$/, '.ts')
          )
      )
    ])
  )
  const known = new Set(KNOWN_CIRCLES.flat())
  const found = findCircles(graph)
  expect(
    found.filter((circle) => circle.some((file) => !known.has(file)))
  ).toEqual([])
  // Shorten the list above when this fails: a circle has become smaller.
  const circular = new Set(found.flat())
  expect([...known].filter((file) => !circular.has(file))).toEqual([])
})
