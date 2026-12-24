---
title: Keep the architecture diagram in your README up to date
description: Draw your monorepo's packages as an SVG with a Node script, show it in light and dark on GitHub, and let CI tell you when the picture is out of date.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/readme-diagram-that-updates-itself/cover.webp
coverAlt: Diagram of 23 packages in five columns. The framework packages on the left point to layer-minimap and interactions, then come engine, renderer and layouts, and everything ends at core on the right.
---

Somebody drew the architecture diagram in your README once, in a drawing tool, on a good day. Since then two packages were split, one was deleted, and the picture still shows the old state. Nobody notices in review, because a pull request that changes a `package.json` does not touch the picture.

A monorepo already contains the facts for that diagram: every `package.json` lists which other packages it needs. In this tutorial you write a Node script that reads them and draws the picture as an SVG, once for light and once for dark mode. Then a GitHub Actions workflow fails when the committed picture no longer matches the code.

![A README section in dark mode with the diagram of 23 GraphSpotlight packages in five columns, arrows pointing right to core](/blog/media/readme-diagram-that-updates-itself/readme-dark.webp 'The GraphSpotlight repository, drawn by the script below. Rendered locally with the github-markdown-css package, not on github.com.')

You need Node 22.18 or newer, which runs TypeScript files directly, and an npm or pnpm workspace. The script needs no browser and no account.

## First, check whether Mermaid is enough

GitHub renders Mermaid code blocks in a README by itself. If you have six packages that rarely change, write this and close the tab:

```text
flowchart LR
  website --> booking
  website --> ui
  booking --> database
```

It is plain text, it reviews well, and it follows the reader's color mode. You can also generate that text from the package list in step 2. The script here is worth its extra files when you want control over the picture: fixed columns, readable text at a known size, no line hidden behind a box, and a file that also works where Mermaid is not rendered.

## 1. Install the packages

In the root of your monorepo:

```sh
npm install --save-dev --save-exact @graphspotlight/core@0.1.0-alpha.3 \
  @graphspotlight/layouts@0.1.0-alpha.3 @graphspotlight/analytics@0.1.0-alpha.3 \
  yaml typescript @types/node@24
```

With pnpm, use `pnpm add -w -D -E` and the same names. If your package manager refuses versions below a minimum age (`minimumReleaseAge` in pnpm), wait until these are old enough or add them to its list of exceptions. Leave out `typescript` and `@types/node` if you have them already; TypeScript must be 5.8 or newer.

The exact versions matter: a new layout version may place a box elsewhere, and you want that change in a pull request of its own.

GraphSpotlight is mostly used to show interactive graphs in a web page. Here we only take its data store, one layout and one analysis function. They run in plain Node.

Add these scripts to the root `package.json`:

```json [package.json]
    "diagram": "node scripts/readme-diagram/main.mts",
    "diagram:check": "node scripts/readme-diagram/main.mts --check",
    "diagram:test": "node --test scripts/readme-diagram/order-test.mts",
    "diagram:types": "tsc -p scripts/readme-diagram"
```

All scripts go into a folder of their own, `scripts/readme-diagram/`. Its configuration for the type check covers only that folder and does not touch your own:

```json [scripts/readme-diagram/tsconfig.json]
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "types": ["node"]
  },
  "include": ["*.mts"]
}
```

## 2. Read the packages

```ts [scripts/readme-diagram/workspace.mts]
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

export interface Package {
  name: string
  private?: boolean
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function read(file: string): unknown {
  // Some Windows editors put an invisible mark in front of the first character.
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  try {
    return file.endsWith('.json') ? JSON.parse(text) : parse(text)
  } catch (error) {
    throw new Error(`Cannot parse ${file}`, { cause: error })
  }
}

function workspacePatterns(root: string): string[] {
  const pnpmFile = join(root, 'pnpm-workspace.yaml')
  const isPnpm = existsSync(pnpmFile)
  const file = isPnpm ? pnpmFile : join(root, 'package.json')
  const config = read(file) as Record<string, string[]>
  return config[isPnpm ? 'packages' : 'workspaces'] ?? []
}

export function readPackages(root: string, skipPrivate = false): Package[] {
  const patterns = workspacePatterns(root)
  const excluded = patterns.filter((pattern) => pattern.startsWith('!'))
  const files = globSync(
    patterns
      .filter((pattern) => !excluded.includes(pattern))
      .map((pattern) => `${pattern}/package.json`),
    {
      cwd: root,
      exclude: ['**/node_modules', ...excluded.map((p) => p.slice(1))]
    }
  )
  const fileOf = new Map<string, string>()
  return files.sort().flatMap((file) => {
    const item = read(join(root, file)) as Package
    if (!item.name || (skipPrivate && item.private)) return []
    const other = fileOf.get(item.name)
    if (other) {
      console.warn(`${file} skipped: ${other} is also named "${item.name}".`)
      return []
    }
    fileOf.set(item.name, file)
    return [item]
  })
}
```

The file ending `.mts` tells Node that this is an ES module, whatever your root `package.json` says. Patterns that start with `!` exclude folders, as in your workspace file.

`globSync` makes no promise about order, so the list is sorted here, and the next file sorts again by name.

A `package.json` without a name is left out. If two have the same name, which happens among examples and test fixtures, the first path wins and the script prints the one it skipped. To keep a whole folder out, add a pattern such as `'**/__tests__'` to `exclude`.

## 3. Turn them into a graph

```ts [scripts/readme-diagram/diagram.mts]
import { reduceTransitiveEdges } from '@graphspotlight/analytics'
import { createGraphStore } from '@graphspotlight/core'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import type { Package } from './workspace.mts'

const BOX_HEIGHT = 30
const COLUMN_GAP = 48
const LETTER_WIDTH = 8.7 // one character of a 14px monospace font, rounded up
const FONT = '14px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'
const THEMES = {
  light: { page: '#fff', box: '#eef4ff', line: '#57606a', text: '#1f2328' },
  dark: { page: '#0d1117', box: '#1c2b45', line: '#9198a1', text: '#f0f6fc' }
}

const withoutScope = (name: string) => name.replace(/^@[^/]+\//, '')
const round = (value: number) => Math.round(value * 10) / 10

function readGraph(packages: Package[]) {
  const names = packages.map((item) => item.name).sort()
  if (names.length === 0) throw new Error('No workspace packages found.')
  const links = packages.flatMap(({ name, dependencies, peerDependencies }) =>
    Object.keys({ ...dependencies, ...peerDependencies })
      .filter((target) => names.includes(target))
      .map((target) => ({ id: `${name} > ${target}`, source: name, target }))
  )
  links.sort((a, b) => (a.id < b.id ? -1 : 1))

  const graph = createGraphStore({
    nodes: names.map((id) => ({ id })),
    edges: links
  })
  const reduction = reduceTransitiveEdges(graph.snapshot())
  if (!reduction.complete) {
    const where = reduction.blockingEdgeIds.join(', ')
    throw new Error(`${reduction.explanation} ${where}`)
  }
  const kept = new Set(reduction.keptEdgeIds)
  return { names, links: links.filter((link) => kept.has(link.id)) }
}
```

Three decisions are in here:

- **Which dependencies count.** `dependencies` and `peerDependencies` do. `devDependencies` don't, because test helpers would connect everything with everything. `optionalDependencies` are ignored too; if your packages use them for each other, add them in both places where `peerDependencies` appears.
- **Which arrows to draw.** If `react` needs `engine` and `engine` needs `core`, the arrow from `react` to `core` adds a line and little information. `reduceTransitiveEdges` removes such arrows and keeps every "can reach" relation. In our own repository 28 of 59 remain. Say so in your README, because a missing arrow no longer means "no direct dependency".
- **What happens with a cycle.** The script stops and names the arrows involved. A drawing in columns cannot be honest about a cycle, and you probably want to know about it anyway.

Names are sorted with plain `sort()` and `<`. `localeCompare` can give another order on a machine with another language setting.

## 4. Place the boxes

```ts [scripts/readme-diagram/diagram.mts]
export async function drawDiagram(packages: Package[]) {
  const { names, links } = readGraph(packages)
  // "@shop/ui" is labelled "ui", unless "@admin/ui" exists as well.
  const shortNames = names.map(withoutScope)
  const labelOf = (name: string) => {
    const label = withoutScope(name)
    return shortNames.filter((other) => other === label).length > 1
      ? name
      : label
  }

  // A package stands one column left of the furthest package it needs.
  const column = new Map(names.map((name) => [name, 0]))
  for (let pass = 0; pass < names.length; pass++) {
    for (const { source, target } of links) {
      const left = column.get(target)! + 1
      column.set(source, Math.max(column.get(source)!, left))
    }
  }
  const widths: number[] = []
  for (const [name, index] of column) {
    const width = labelOf(name).length * LETTER_WIDTH + 20
    widths[index] = Math.max(widths[index] ?? 0, width)
  }

  const nodes = names.map((id) => ({
    id,
    size: { width: widths[column.get(id)!], height: BOX_HEIGHT }
  }))
  // An invisible node behind the last column keeps all columns lined up.
  nodes.push({ id: 'anchor >', size: { width: 0, height: 0 } })
  const edges = names
    .filter((name) => column.get(name) === 0)
    .map((id) => ({ id: `${id} >`, source: id, target: 'anchor >' }))

  // A line that passes a column gets a thin slot there, so no box covers it.
  const routes = links.map(({ id, source, target }) => {
    const stops = [source]
    for (let at = column.get(source)! - 1; at > column.get(target)!; at--) {
      stops.push(`${id} ${at}`)
      nodes.push({ id: `${id} ${at}`, size: { width: widths[at], height: 6 } })
    }
    stops.push(target)
    stops.slice(1).forEach((next, index) => {
      edges.push({ id: `${id} ${next}`, source: stops[index], target: next })
    })
    return stops
  })

  const graph = createGraphStore({ nodes, edges }).snapshot()
  const layout = createHierarchicalLayout({
    direction: 'LR',
    rankSpacing: COLUMN_GAP,
    nodeSpacing: 12
  })
  const { positions, bounds } = layout.run(graph, {
    geometry: {
      units: 'world',
      provenance: {
        graphVersion: graph.version,
        styleRevision: 0,
        metricsRevision: 0
      },
      nodes: graph.nodes.map(({ id, key }, index) => ({
        id,
        key,
        size: nodes[index].size,
        padding: { top: 0, right: 0, bottom: 0, left: 0 }
      })),
      labels: []
    }
  })
  if (!bounds) throw new Error('The layout returned no positions.')
```

Node cannot measure text without a font library, and the reader's fonts are unknown anyway. So the diagram uses a monospace font, where every character has the same width. For the ones we measured, that was at most 0.611 times the font size. At 14 pixels this gives 8.6, and we reserve 8.7 plus 20 pixels per box.

The layout then gets real box sizes, so boxes do not overlap. The thin slots do the same for lines: a line that skips a column reserves its own row there and never runs behind an unrelated box.

## 5. Write the SVG

```ts [scripts/readme-diagram/diagram.mts]
  const boxes = new Map(
    positions.map(({ id, position }, index) => {
      const { width } = nodes[index].size
      const left = round(position.x - width / 2 - bounds.minX + 12)
      const y = round(position.y - bounds.minY + 12)
      return [id, { left, right: round(left + width), y, width: round(width) }]
    })
  )
  const lines = routes.map((stops) => {
    const [start, ...rest] = stops.map((id) => boxes.get(id)!)
    let from = start
    const curves = rest.map((to) => {
      const middle = round((from.right + to.left) / 2)
      const curve = `H${from.right}C${middle} ${from.y} ${middle} ${to.y} ${to.left} ${to.y}`
      from = to
      return curve
    })
    return `<path d="M${start.right} ${start.y}${curves.join('')}"/>`
  })
  const labels = names.map((name) => {
    const { left, y, width } = boxes.get(name)!
    return `<rect x="${left}" y="${y - BOX_HEIGHT / 2}" width="${width}" height="${BOX_HEIGHT}" rx="6"/><text x="${round(left + width / 2)}" y="${y + 5}">${labelOf(name)}</text>`
  })
  const width = Math.ceil(bounds.maxX - bounds.minX + 24 - COLUMN_GAP)
  const height = Math.ceil(bounds.maxY - bounds.minY + 24)

  const render = (theme: keyof typeof THEMES) => {
    const { page, box, line, text } = THEMES[theme]
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>path{fill:none;stroke:${line};marker-end:url(#tip)}rect{fill:${box};stroke:${line}}text{fill:${text};font:${FONT};text-anchor:middle}</style>
<marker id="tip" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" orient="auto"><polygon points="0,0 8,4 0,8" fill="${line}"/></marker>
<rect width="${width}" height="${height}" style="fill:${page};stroke:none"/>
${[...lines, ...labels].join('\n')}
</svg>
`
  }
  return { width, light: render('light'), dark: render('dark') }
}
```

An SVG inside an `<img>` cannot load web fonts, stylesheets or scripts from elsewhere. Everything this one needs is in the file. It also paints its own background, so the dark picture stays readable if someone opens it on a white page.

Coordinates are rounded to one decimal. That keeps the file short and the diffs readable.

Now the command that ties it together:

```ts [scripts/readme-diagram/main.mts]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { drawDiagram } from './diagram.mts'
import { readPackages } from './workspace.mts'

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: '.' },
    out: { type: 'string', default: 'docs' },
    'skip-private': { type: 'boolean', default: false },
    check: { type: 'boolean', default: false }
  }
})
const packages = readPackages(values.root, values['skip-private'])
const diagram = await drawDiagram(packages)

for (const theme of ['light', 'dark'] as const) {
  const file = join(values.out, `architecture-${theme}.svg`)
  if (!values.check) {
    mkdirSync(values.out, { recursive: true })
    writeFileSync(file, diagram[theme])
    console.log(`${file}: ${packages.length} packages, ${diagram.width}px wide`)
  } else if (
    !existsSync(file) ||
    readFileSync(file, 'utf8') !== diagram[theme]
  ) {
    console.error(
      `${file} is out of date. Run "npm run diagram" and commit it.`
    )
    process.exitCode = 1
  }
}
```

Run it:

```sh
npm run diagram
```

You should see two lines, each with the number of packages and the width. Open `docs/architecture-light.svg` in a browser. If your repository has private example or test packages that only add noise, append `--skip-private` to `diagram` **and** `diagram:check` in `package.json`. If your apps are private and belong in the picture, leave it off.

To try the script on another checkout, use `npm run diagram -- --root ../other-repo --out .`

## 6. Put it into the README

```html [README.md]
<picture>
  <source
    media="(prefers-color-scheme: dark)"
    srcset="docs/architecture-dark.svg"
  />
  <img
    src="docs/architecture-light.svg"
    alt="Which package of this repository depends on which. Arrows point to the dependency."
  />
</picture>
```

GitHub picks the source that fits the reader's color mode. Keep numbers and package names out of the `alt` text, or you have a second thing that goes stale. If the structure matters to your readers, also describe it in a sentence or two of prose.

Watch the width that the script printed. GitHub shrinks a picture to the width of the README column. We plan with 830 pixels for a wide desktop window. Our diagram is exactly 830 pixels wide and shows its text at the full 14 pixels. One release earlier it had four columns and 701 pixels. Then the framework packages began to use `layer-minimap`, which is the kind of change nobody redraws a picture for.

![The 20 public packages of Changesets in five columns, from cli on the left to types on the right, with smaller but readable text](/blog/media/readme-diagram-that-updates-itself/changesets.webp 'Changesets at 830 pixels. Lines that skip a column keep their own row.')

[Changesets](https://github.com/changesets/changesets), an MIT-licensed monorepo, comes out at 1,047 pixels for its 20 public packages. Shrunk to 830, the text is 11 pixels high. That is still readable on a desktop. On a phone neither is: at 342 pixels even our own diagram has text under 6 pixels, and you have to zoom.

## 7. Prove that the output is stable

A check that compares files is only useful if the same input always gives the same bytes. The first test reverses the order of packages and dependencies. The second checks that `@shop/ui` and `@admin/ui` do not both end up as "ui":

```ts [scripts/readme-diagram/order-test.mts]
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawDiagram } from './diagram.mts'
import type { Package } from './workspace.mts'

const packages: Package[] = [
  {
    name: '@shop/website',
    dependencies: { '@shop/ui': '1', '@shop/api': '1' }
  },
  { name: '@shop/api', dependencies: { '@shop/dates': '1' } },
  { name: '@shop/ui', dependencies: { '@shop/dates': '1' } },
  { name: '@admin/ui', dependencies: { '@shop/ui': '1', '@shop/api': '1' } },
  { name: '@shop/dates' }
]

test('the order of the files does not change the picture', async () => {
  const reversed = packages.toReversed().map((item) => ({
    ...item,
    dependencies: Object.fromEntries(
      Object.entries(item.dependencies ?? {}).reverse()
    )
  }))
  assert.deepEqual(await drawDiagram(reversed), await drawDiagram(packages))
})

test('packages with the same last part get their full name', async () => {
  const { light } = await drawDiagram(packages)
  for (const label of ['@shop/ui', '@admin/ui', 'dates']) {
    assert.ok(light.includes(`>${label}</text>`))
  }
})
```

Run `npm run diagram:test`; it should report two passing tests. The file is called `order-test.mts` because Vitest and Jest would try to run a `.test.mts` file as one of theirs.

One more trap is Git on Windows, which may convert line endings at checkout. This line prevents it, and also folds the SVG diffs in pull requests on GitHub:

```text [.gitattributes]
docs/architecture-*.svg text eol=lf linguist-generated
```

Now commit the scripts, `package.json`, the lockfile, `.gitattributes`, the README and both pictures. Then run `npm run diagram` again: `git status` should show no change.

## 8. Let CI check the picture

Start with this variant. It only reads, so there is little that can go wrong:

```yaml [.github/workflows/readme-diagram.yml]
name: README diagram

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
      - run: npm run diagram:check
```

When somebody adds a dependency and forgets the picture, the job fails with:

```text
docs/architecture-light.svg is out of date. Run "npm run diagram" and commit it.
docs/architecture-dark.svg is out of date. Run "npm run diagram" and commit it.
```

The author runs the command, and the new picture is part of the same pull request, where a reviewer can see it.

The job's token can only read, and `persist-credentials: false` stops the checkout from leaving it in the Git configuration. Keep the event `pull_request`. With `pull_request_target`, the checkout takes the base branch by default, so the check would not even test the pull request. People then add the pull request's head as `ref`, and code from a stranger runs with your repository's rights.

There is no `paths` filter on purpose. If you make the check required, a run skipped by such a filter stays pending and blocks the merge.

Two open pull requests can each change the picture. After the first is merged, the second has a conflict in the SVG files or fails the check. Don't resolve that by hand: merge `main` into the branch, accept either version of the two files, run `npm run diagram` and commit.

For pnpm, add `pnpm/action-setup` before `setup-node`. It needs a `packageManager` field in your `package.json` or a `version` input. Then replace `npm ci` with `pnpm install --frozen-lockfile`, also with `--ignore-scripts`.

## 9. Or let CI commit the picture

If you prefer that nobody has to think about it, use this file **instead of** the first one:

```yaml [.github/workflows/update-readme-diagram.yml]
name: Update README diagram

on:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: readme-diagram

jobs:
  draw:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 24
          package-manager-cache: false
      - run: npm ci --ignore-scripts
      - run: npm run diagram
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: diagram
          path: |
            docs/architecture-light.svg
            docs/architecture-dark.svg
          if-no-files-found: error
          retention-days: 1

  commit:
    needs: draw
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: diagram
          path: ${{ runner.temp }}/diagram
      - name: Accept two plain files of at most 200 KB and nothing else
        run: |
          cd "$RUNNER_TEMP/diagram"
          expected="$(printf 'f architecture-%s.svg\n' dark light)"
          found="$(find . -mindepth 1 -size -201k -printf '%y %P\n' | LC_ALL=C sort)"
          all="$(find . -mindepth 1 | wc -l)"
          if [ "$found" != "$expected" ] || [ "$all" -ne 2 ]; then
            echo "Unexpected content:"
            ls -lA
            exit 1
          fi
      - name: Commit the pictures if they changed
        run: |
          cp "$RUNNER_TEMP"/diagram/architecture-{light,dark}.svg docs/
          git add docs/architecture-light.svg docs/architecture-dark.svg
          if git diff --cached --quiet; then exit 0; fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git commit -m "Update the README diagram"
          git push origin HEAD:main
```

It runs only on `main`, never for a pull request, and it has two jobs for a reason. Steps of one job share a machine. A malicious npm package that runs in one step can plant a Git hook or replace a program on the `PATH`, and a later step then hands over its token. So `draw` runs the npm code with a token that can only read. `commit` starts on a new machine, runs no npm code, and takes over nothing but two plain files with known names and a limited size.

The long values after `@` are commit SHAs. A tag like `v7` can be moved to other code later, a SHA cannot. To look one up, run `git ls-remote https://github.com/actions/checkout "v7.0.1*"`; if a line ending in `^{}` appears, use that one. Dependabot and Renovate can update the SHA and the version comment together.

Know what is left before you choose this variant:

- The content of the pictures still comes from the job that ran npm code, and nobody reviews it. A bad package could draw something wrong or offensive. It cannot run a script in your README, because browsers don't run scripts in an SVG shown through `<img>`. That protection ends when somebody opens the file directly, so be careful if you also publish `docs/` as a website.
- A push made with `GITHUB_TOKEN` [does not start other push workflows](https://docs.github.com/en/actions/concepts/security/github_token). So there is no endless loop. It also means that your tests and a deployment on push do not run for that commit.
- If `main` accepts changes only through pull requests, the push is rejected. Use the check from step 8 then. Don't weaken the branch rule for a picture.
- Both jobs work on the commit that started the run. If somebody pushes to `main` meanwhile and the picture changed, the push of the older run is rejected and that run turns red. The run for the newer commit waits for it, then draws the newer state.

## Limits and larger repositories

The picture shows what `package.json` declares. It does not know about HTTP calls, queues or imports that nobody declared.

How many packages fit depends on the length of their names and the number of columns, so trust the printed width and not a package count. Our 23 packages need 830 pixels. The 6 in the Apollo Server repository need 962, because their names are long. If yours is too wide, draw one picture per area by filtering the list after `readPackages`, or leave out the leaves that nobody asks about. For a graph people need to search and expand, a page with an interactive view is the better place, such as our [dependency explorer](/docs/guides/dependency-explorer.html).

GraphSpotlight can also [export a complete Canvas scene as SVG, PNG or PDF](/docs/guides/headless-export.html). That package starts a headless Chromium, and its text depends on the fonts of the machine, so we did not use it for a check that compares bytes.

To change the arrangement, see the [layout guide](/docs/guides/layouts.html). The [analytics guide](/docs/guides/analytics.html) covers the arrow reduction and other questions you can ask the same graph, such as which packages lie within two steps of another. GraphSpotlight is a public alpha under the MIT license, and its APIs can still change.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
