---
title: Find circular imports in a TypeScript project and see them
description: Resolve every import with the TypeScript compiler, separate the type-only ones, and click through each cycle on a map of folders and files.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/typescript-import-graph/cover.webp
coverAlt: Files and folders of the Hono source code. Red arrows mark circular imports between files in the jsx folder. A list beside the graph names seven cycles.
---

An import cycle often shows up as an error that seems to have nothing to do with
imports. A constant is read "before initialization", or a class extends
`undefined`, and it depends on which file was loaded first. The stack trace names
one file. The cycle has at least two, and in an unfamiliar codebase you don't
know the others yet.

This tutorial builds two small tools: a script that asks the TypeScript compiler
where every import leads, and a page that draws the answer and lists the cycles.
This is the finished page with the source of
[Hono](https://github.com/honojs/hono), an MIT-licensed web framework. Click a
cycle in the list, or a square to open that folder.

```demo
{ "src": "/blog/demos/typescript-import-graph/index.html", "title": "Imports and import cycles in the Hono source code", "height": 640 }
```

You need Node.js 22.18 or later, which runs TypeScript files directly. No account
is needed, and your code stays on your computer.

## 1. Set up the project

Create an empty folder with these three files, plus two folders named `scripts`
and `src`:

```json [package.json]
{
  "name": "typescript-import-graph",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "graph": "node scripts/import-graph.ts",
    "dev": "vite",
    "typecheck": "tsc",
    "build": "tsc && vite build"
  },
  "dependencies": {
    "@graphspotlight/analytics": "0.1.0-alpha.3",
    "@graphspotlight/core": "0.1.0-alpha.3",
    "@graphspotlight/layouts": "0.1.0-alpha.3",
    "@graphspotlight/react": "0.1.0-alpha.3",
    "@graphspotlight/renderer": "0.1.0-alpha.3",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.0.0",
    "typescript": "^6.0.0",
    "vite": "^8.4.6"
  }
}
```

```json [tsconfig.json]
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client", "node"],
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true
  },
  "include": ["src", "scripts"]
}
```

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Import graph</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Run `npm install`. TypeScript is held at version 6 on purpose. The main entry of
the `typescript` 7 package exports only a version number, and the compiler
functions used below are gone from it. The project you analyze can use another
version, as long as TypeScript 6 understands its `tsconfig.json`.

## 2. Ask the compiler for the imports

Searching for `from '…'` with a regular expression finds names such as
`@/lib/user` or `./jsx`, but not the file behind them. That depends on `paths`,
`index.ts` files and the module resolution setting. The compiler already knows
those rules.

It also knows which imports disappear. `import type` is always removed from the
JavaScript. A plain `import { User }` is normally removed too if `User` is only an
interface. Such an import cannot cause a cycle at runtime. The script does not
guess: it compiles each file in memory and checks which module names are left.

The page and the script share two types. Start `src/graph.ts` with them:

```ts [src/graph.ts]
export interface Import {
  from: string
  to: string
  typeOnly: boolean
}
export interface ImportGraph {
  files: string[]
  imports: Import[]
}
```

Then add the script:

```ts [scripts/import-graph.ts]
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
```

`modulesIn` walks through the syntax tree of a file. It finds static imports,
re-exports, and `import()` or `require()` with a fixed string. It also finds types
written as `import('./user').User`, which count as type-only. `resolveModuleName` turns
each name into a path. Imports of npm packages are dropped, because they lead
outside the project.

Try it on Hono, next to your project folder:

```sh
git clone --depth 1 https://github.com/honojs/hono ../hono
npm run graph -- ../hono/tsconfig.build.json
```

You should see a line like `157 files, 453 imports`. These are the numbers for
commit `602ee77`; yours will differ a little. In that version, 183 of the 453
imports are type-only.

For your own project, pass the path of its `tsconfig.json`. If the script says
that the file lists no files, it probably only references others. Vite's React
template does that, and the one to pass is `tsconfig.app.json`.

## 3. Find the cycles

Two files belong to the same tangle if each can reach the other by following
imports. Graph theory calls that a strongly connected component. It tells you
that a tangle exists, but not where to cut it, so you also want the actual loops.
`investigateGraph` from `@graphspotlight/analytics` returns both. Put these two
imports at the top of `src/graph.ts`:

```ts [src/graph.ts]
import { investigateGraph } from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
```

And this below the types:

```ts [src/graph.ts]
export interface NodeData {
  files: number
  inCycle: boolean
}
export interface EdgeData {
  typeOnly: boolean
  inCycle: boolean
}

/** All files as a graph, and the closed loops in it. */
export function findCycles(files: string[], imports: Import[]) {
  const all = createGraphStore({
    nodes: files.map((id) => ({ id })),
    edges: imports.map(({ from, to }) => ({
      id: `${from} ${to}`,
      source: from,
      target: to,
      directed: true
    }))
  }).snapshot()
  const result = investigateGraph(all, all, {
    kind: 'cycles',
    scope: 'source',
    cycleEvidence: { maxRoutesPerComponent: 20 }
  })
  const found = result.cycleEvidence
  return {
    // Each route repeats its first file at the end.
    cycles: (found?.routes ?? []).map((route) => route.nodeIds.map(String)),
    complete: !found?.componentLimitReached && !found?.workLimitReached,
    cycleImports: new Set(result.edgeIds.map(String))
  }
}
```

`cycleImports` holds every import inside a tangle. `cycles` holds closed loops,
each of which shows at least one import that the earlier ones did not. A tangle
can contain a huge number of loops, so this list is a selection and stops at 20
per tangle. When it stops early, `complete` is false and the page says "or more".

## 4. Fold files into folders

At 157 files, one circle per file is already hard to read. So a closed folder
becomes one node, and all imports into or out of it become one arrow per
neighbor. Only an open folder shows what is inside. Finish `src/graph.ts`:

```ts [src/graph.ts]
/** The outermost closed folder around a file, or the file itself. */
export function nodeOf(file: string, open: ReadonlySet<string>): string {
  return foldersOf(file).find((folder) => !open.has(folder)) ?? file
}

/** 'src/jsx/base.ts' is in 'src/' and 'src/jsx/'. */
export function foldersOf(file: string): string[] {
  return [...file.matchAll(/\//g)].map(({ index }) => file.slice(0, index + 1))
}

/** Each name once, the most frequent first. */
export function byFrequency(names: string[]): string[] {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
}

/** One node per closed folder and per visible file, with their imports merged. */
export function fold(
  files: string[],
  imports: Import[],
  open: ReadonlySet<string>,
  cycleImports: ReadonlySet<string>
): RawGraph<NodeData, EdgeData> {
  const nodes = new Map<string, NodeData>()
  const edges = new Map<string, EdgeData & { from: string; to: string }>()
  for (const file of files) {
    const id = nodeOf(file, open)
    const data = nodes.get(id) ?? { files: 0, inCycle: false }
    nodes.set(id, { ...data, files: data.files + 1 })
  }
  for (const entry of imports) {
    const from = nodeOf(entry.from, open)
    const to = nodeOf(entry.to, open)
    const inCycle = cycleImports.has(`${entry.from} ${entry.to}`)
    if (inCycle) for (const id of [from, to]) nodes.get(id)!.inCycle = true
    if (from === to) continue // Both files are in the same closed folder.
    const id = `${from} ${to}`
    const known = edges.get(id) ?? { typeOnly: true, inCycle: false }
    edges.set(id, {
      from,
      to,
      typeOnly: known.typeOnly && entry.typeOnly,
      inCycle: known.inCycle || inCycle
    })
  }
  return {
    nodes: [...nodes].map(([id, data]) => ({
      id,
      label: shortLabel(id),
      data
    })),
    edges: [...edges].map(([id, { from, to, ...data }]) => ({
      id,
      source: from,
      target: to,
      directed: true,
      data
    }))
  }
}

/** The last two parts: 'src/jsx/' or 'jsx/base.ts'. */
export const shortLabel = (id: string) =>
  /[^/]+\/?[^/]+\/?$/.exec(id)?.[0] ?? id
```

The cycles are always computed from files, before folding. That order matters. If
`a/one.ts` imports `b/two.ts` and `b/three.ts` imports `a/four.ts`, the two folders
point at each other although no file is in a cycle. On the page, such a pair of
arrows stays gray. Red means that real files form a loop.

## 5. Give it a look

Folders are squares that grow with their number of files. The six largest areas
get a color, cycles get red, and type-only imports are dashed. This is
`src/look.ts`:

```ts [src/look.ts]
import type { GraphStyleRules } from '@graphspotlight/react'
import { createAtlasTheme } from '@graphspotlight/renderer'
import { byFrequency, foldersOf, type EdgeData, type NodeData } from './graph'

const red = '#e5383b'
const gray = '#8592a6'
const palette = [
  '#257de0',
  '#f2a600',
  '#00a888',
  '#8b6cf0',
  '#ee7fac',
  '#f47230'
]

function createLook(mode: 'light' | 'dark') {
  const { theme, interactionStyles } = createAtlasTheme(mode)
  return {
    theme,
    interactionStyles: {
      ...interactionStyles,
      highlight: {
        node: { stroke: red, strokeWidth: 5 },
        edge: { stroke: red, strokeWidth: 4 },
        label: { fill: theme.label.fill }
      }
    }
  }
}
export const looks = { light: createLook('light'), dark: createLook('dark') }

/** Colors for the six largest areas, such as 'src/jsx/'. The rest is gray. */
export function createColors(files: string[]) {
  const areaOf = (path: string) => foldersOf(path).slice(0, 2).join(' ')
  const areas = byFrequency(files.map(areaOf))
  return (path: string) => palette[areas.indexOf(areaOf(path))] ?? gray
}

export const createStyleRules = (
  colorOf: (path: string) => string
): GraphStyleRules<NodeData, EdgeData> => ({
  nodes: [
    {
      id: 'folder-or-file',
      appearance: ({ id, data }) => ({
        node: {
          shape: String(id).endsWith('/') ? 'rounded-rect' : 'circle',
          radius: 8 + 2 * Math.sqrt(data?.files ?? 1),
          fill: colorOf(String(id)),
          stroke: data?.inCycle ? red : colorOf(String(id)),
          strokeWidth: 4
        }
      })
    }
  ],
  edges: [
    {
      id: 'import',
      appearance: ({ data }) => ({
        edge: {
          strokeDash: data?.typeOnly ? [3, 4] : [],
          ...(data?.inCycle ? { stroke: red, strokeWidth: 2.5 } : {})
        }
      })
    }
  ]
})
```

## 6. Draw the page

```tsx [src/App.tsx]
import { useEffect, useMemo, useState } from 'react'
import { createForceLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { byFrequency, findCycles, fold } from './graph'
import { foldersOf, nodeOf, shortLabel } from './graph'
import type { EdgeData, ImportGraph, NodeData } from './graph'
import { createColors, createStyleRules, looks } from './look'

const layout = createForceLayout({
  linkDistance: 130,
  chargeStrength: -900,
  collisionRadius: 48
})
const fit = { padding: 24, extent: 'rendered', maxZoom: 1.2 } as const

export function App({ data, dark }: { data: ImportGraph; dark: boolean }) {
  const [open, setOpen] = useState(() => {
    // Start with the largest top folder open.
    const topFolders = data.files.flatMap((file) => foldersOf(file).slice(0, 1))
    return new Set(byFrequency(topFolders).slice(0, 1))
  })
  const [withTypes, setWithTypes] = useState(false)
  const [active, setActive] = useState<string[]>([])
  const [view, setView] = useState<GraphRef<NodeData, EdgeData> | null>(null)

  const colorOf = useMemo(() => createColors(data.files), [data])
  const styleRules = useMemo(() => createStyleRules(colorOf), [colorOf])
  const found = useMemo(() => {
    const imports = data.imports.filter((entry) => withTypes || !entry.typeOnly)
    return { imports, ...findCycles(data.files, imports) }
  }, [data, withTypes])
  const graph = useMemo(
    () => fold(data.files, found.imports, open, found.cycleImports),
    [data, found, open]
  )
  const highlight = useMemo(() => {
    const ids = active.map((file) => nodeOf(file, open))
    return {
      highlightedNodeIds: ids,
      highlightedEdgeIds: ids.slice(1).map((id, index) => `${ids[index]} ${id}`)
    }
  }, [active, open])

  // Move the camera to the active cycle, or show everything.
  useEffect(() => {
    const engine = view?.getEngine()
    if (!engine) return
    const points = engine
      .snapshot()
      .nodes.filter((node) =>
        highlight.highlightedNodeIds.includes(String(node.id))
      )
      .flatMap((node) => node.position ?? [])
    if (points.length === 0) {
      engine.fitToView(fit)
      return
    }
    const x = points.reduce((sum, point) => sum + point.x, 0) / points.length
    const y = points.reduce((sum, point) => sum + point.y, 0) / points.length
    const reach = Math.max(
      ...points.map((point) => Math.hypot(point.x - x, point.y - y))
    )
    const { width, height } = engine.getViewport()
    const zoom = Math.min(1.2, Math.min(width, height) / 2 / (reach + 110))
    engine.animateViewport({ center: { x, y }, zoom }, { durationMs: 300 })
  }, [view, graph, highlight])

  function toggleFolder(folder: string) {
    const next = new Set(open)
    if (!next.delete(folder)) next.add(folder)
    setOpen(next)
    setActive([])
  }
  function showCycle(files: string[]) {
    setOpen(new Set(files.flatMap(foldersOf)))
    setActive(files)
  }

  return (
    <div className="app">
      <Graph
        className="graph"
        ariaLabel="Files and folders with their imports"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        fitToViewOnLayout={fit}
        {...(dark ? looks.dark : looks.light)}
        styleRules={styleRules}
        highlight={highlight}
        tooltip={(item) =>
          String('nodeId' in item ? item.nodeId : item.edgeId).replace(
            ' ',
            ' → '
          )
        }
        onReady={setView}
        onSelectionChange={({ selectedNodeIds: [id] }) => {
          if (String(id).endsWith('/')) toggleFolder(String(id))
        }}
      />
      <aside>
        <p>Click a square to open that folder. Click here to close it:</p>
        <ul className="folders">
          {[...open].sort().map((folder) => (
            <li key={folder}>
              <button
                aria-label={`Close ${folder}`}
                onClick={() => toggleFolder(folder)}
              >
                <i style={{ background: colorOf(folder) }} /> {folder} ×
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => void view?.runLayout({ fitToView: fit })}>
          Arrange again
        </button>
        <h2>
          Cycles: {found.cycles.length}
          {found.complete ? '' : ' or more'}
        </h2>
        <label>
          <input
            type="checkbox"
            checked={withTypes}
            onChange={() => {
              setWithTypes(!withTypes)
              setActive([])
            }}
          />{' '}
          Include type-only imports
        </label>
        <ul>
          {found.cycles.map((files) => (
            <li key={files.join(' ')}>
              <button
                aria-pressed={files === active}
                onClick={() => showCycle(files)}
              >
                {files.map(shortLabel).join(' → ')}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
```

`graphUpdatePolicy="preserve"` keeps every node where it is when a folder opens,
and places the new ones near their neighbors. After opening several folders it can
get crowded, and "Arrange again" runs the layout from scratch. The effect moves the
camera to the active cycle. Selecting works with the keyboard too: tab to the
graph, move with the arrow keys and press Enter on a folder.

The entry file passes the data and the color mode:

```tsx [src/main.tsx]
import { createRoot } from 'react-dom/client'
import { App } from './App'
import type { ImportGraph } from './graph'
import data from './graph.json'
import './style.css'

const root = createRoot(document.querySelector('#root')!)
const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const render = () =>
  root.render(<App data={data satisfies ImportGraph} dark={darkMode.matches} />)
darkMode.addEventListener('change', render)
render()
```

Last, `src/style.css`. The graph needs a height, or it stays blank. This short
version is enough:

```css
:root {
  color-scheme: light dark;
}
body {
  margin: 0;
  font:
    14px/1.4 system-ui,
    sans-serif;
}
.app {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  height: 100vh;
}
.graph {
  height: 100%;
}
aside {
  overflow: auto;
  padding: 16px;
}
ul {
  display: grid;
  gap: 6px;
  padding: 0;
  list-style: none;
}
button[aria-pressed='true'] {
  outline: 2px solid #e5383b;
}
i {
  display: inline-block;
  width: 10px;
  height: 10px;
}
@media (max-width: 640px) {
  .app {
    grid-template: 55vh auto / minmax(0, 1fr);
    height: auto;
  }
}
```

Run `npm run dev` and open the address it prints. You should see nine folders,
nine files and "Cycles: 7". Two folders have a red border, `src/helper/` and
`src/jsx/`, because the cycles are inside them.

![Nine squares for folders and nine circles for files, connected by arrows. The helper and jsx squares have red borders.](/blog/media/typescript-import-graph/folders.webp 'The first view. src/types.ts has no arrows, because every import of it is type-only. A name is left out where it would cover another one; hover to read it.')

## 7. Check the result with a second tool

[madge](https://github.com/pahen/madge) finds cycles too. For TypeScript files it
also asks the compiler where an import leads, but it reads the imports with a
parser of its own. It counts type-only imports by default, so put this into a file
named `.madgerc` in the Hono folder:

```json
{ "detectiveOptions": { "ts": { "skipTypeImports": true } } }
```

```sh
npx madge@8 --circular --extensions ts --ts-config tsconfig.build.json \
  --exclude '\.test\.ts$' src
```

It reports six cycles, and ours lists seven. The files are the same ten. The
seventh loop runs through three files that madge already names in shorter loops.
We also ran
[dependency-cruiser](https://github.com/sverweij/dependency-cruiser), which
reported the same seven.

If you want a check that fails in CI, use one of these instead of our script.
dependency-cruiser is the better choice for rules, such as "nothing in `utils` may
import from `features`". madge gives a quick answer without any setup. The page
helps with the next question: where these files sit, and what else hangs on them.

## When a cycle matters

Many cycles are harmless. In Hono, `streaming/index.ts` re-exports `text.ts`, and
`text.ts` imports `stream` from `index.ts`. It uses `stream` only inside a function,
and by the time someone calls that, both files have finished loading.

It goes wrong when a file needs the other one's value while it is still loading:

```js
// a.js
import { b } from './b.js'
export const a = 1

// b.js
import { a } from './a.js'
export const b = a + 1
```

Start `a.js` and Node.js stops with "Cannot access 'a' before initialization".
Start `b.js` and it works. The same happens with `class X extends Y`, decorators
and lookup tables at the top of a file. So for each cycle, ask whether an import is
used outside a function. If so, move the shared value into a third file that both
import.

Now check "Include type-only imports". In Hono, the largest tangle grows from 4
files to 17. The added links don't exist at runtime. It can still matter to you when you
want to move a folder into its own package.

Our own code has a cycle as well. In the engine package of GraphSpotlight, seven
files import each other in a circle, and madge agrees on those seven.

## Limits

- `import()` counts as a runtime import. It usually runs later, so a loop that
  closes only through `import()` rarely causes the error above.
- Names that are computed at runtime and aliases that exist only in a bundler
  config are not found. Neither are imports inside `.vue` or `.svelte` files.
- The script looks for `import` and `require` in the compiled code. A project that
  still compiles to AMD, UMD or SystemJS would show every import as type-only.
- We tried the page with up to 305 files. With several thousand, start with the
  `tsconfig.json` of one package. A single folder with hundreds of files stays
  crowded once you open it.
- GraphSpotlight is a public alpha, so its API can change. The versions above are
  pinned for that reason.

To see a public repository without writing code, open the
[repository map](/react/repo-map/index.html). It draws files inside their folders, and
[Drawing 1,356 imports without a hairball](/blog/lines-through-folders/index.html)
explains how.

From here, the [analytics guide](/docs/guides/analytics.html) shows how to find
everything that depends on one file, and the
[layout guide](/docs/guides/layouts.html) has alternatives to the force layout, such
as layers from importer to imported.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
