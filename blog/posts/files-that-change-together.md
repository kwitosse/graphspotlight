---
title: Which files change together? Ask git and draw the answer
description: Find files that never import each other but keep changing in the same commits, with a small Node script and an interactive graph.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/files-that-change-together/cover.webp
coverAlt: Graph of 49 files from the Fastify repository. Lines join files that often changed in the same commit, and thicker lines mean a stronger link. A list of all pairs stands next to it.
---

You change an error code, the tests pass, and in review someone writes: "You also need to update the docs page." No import connects the two files, so neither the compiler nor your editor could tell you. The people who worked on the project before you did know, and they left a record: the same files, in the same commits, again and again.

This tutorial reads that record. A Node script without dependencies counts which files change together, and a small page draws the result. This is what you build, with the history of [Fastify](https://github.com/fastify/fastify), an MIT-licensed web framework. Click a line to see the commits behind it, or drag the slider to keep only the stronger pairs.

```demo
{ "src": "/blog/demos/files-that-change-together/index.html", "title": "Files in the Fastify repository that often change in the same commit. Thicker lines are stronger pairs.", "height": 620, "phoneHeight": 760 }
```

You need Node 22 or later, git, and a repository with some history. No accounts.

## 1. Create the project and get a history

```sh
npm create vite@latest cochange -- --template vanilla-ts
cd cochange
npm install --save-exact @graphspotlight/analytics@0.1.0-alpha.3 \
  @graphspotlight/engine@0.1.0-alpha.3 @graphspotlight/interactions@0.1.0-alpha.3 \
  @graphspotlight/layouts@0.1.0-alpha.3 @graphspotlight/renderer@0.1.0-alpha.3
rm -r src/*
mkdir scripts
git clone https://github.com/fastify/fastify.git ../fastify
```

If the first command offers to install and start the app, decline. To get exactly the numbers below, run `git -C ../fastify checkout 683453c4`. To look at your own project, skip the clone and use its path in step 3.

## 2. Read the log

`git log --name-only` prints the files of each commit and is fine for a first look. For counting we use `--name-status`, because it also reports renames with the old and the new path.

```js [scripts/cochange.mjs]
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import process from 'node:process'

const repo = process.argv[2] ?? '.'
const maxFiles = 30 // Ignore formatting runs and mass renames.
const minShared = 10 // Ignore pairs that met only a few times.
const minScore = 0.2

const git = (command) =>
  execFileSync('git', ['-C', repo, ...command.split(' ')], {
    encoding: 'utf8',
    maxBuffer: Infinity
  }).split('\0')

// 1. Read the log, newest commit first. With -z, a NUL byte ends every field.
const fields = git(
  'log --no-merges --find-renames --name-status -z --format=%h%x09%s'
).map((field) => field.replace(/^\n/, ''))
const commits = []
for (let i = 0; i < fields.length; i++) {
  if (fields[i] === '') continue
  if (/^R\d+$/.test(fields[i])) {
    const from = fields[++i]
    commits.at(-1).files.push({ path: fields[++i], from })
  } else if (/^[A-Z]$/.test(fields[i])) {
    commits.at(-1).files.push({ path: fields[++i] })
  } else {
    const [hash, ...subject] = fields[i].split('\t')
    commits.push({ hash, subject: subject.join('\t'), files: [] })
  }
}
```

Four details matter here:

- **`-z`** separates everything with NUL bytes. Without it, git quotes paths with special characters, and a parser that splits on lines or spaces breaks sooner or later.
- **`--no-merges`** leaves merge commits out. The commits they bring in are already in the log.
- **A path can look like anything**, even like a status letter. The loop therefore takes the path right after its status and never has to guess.
- **`%h` and `%s`** are the short hash and the subject. The script never reads names or e-mail addresses.

## 3. Count and score the pairs

Raw counts favor files that change all the time. A changelog shares commits with everything. So we divide the shared commits by all commits that touched at least one of the two files, which is known as the Jaccard index.

A small example with five commits:

| Commit | `api.js` | `api.md` |
| ------ | -------- | -------- |
| 1      | changed  | changed  |
| 2      | changed  | changed  |
| 3      | changed  |          |
| 4      | changed  |          |
| 5      |          | changed  |

Two commits are shared and five touched either file, so the score is 2 / 5 = 40%. Another common measure is confidence: of the 3 commits that changed `api.md`, 2 also changed `api.js`, which is 67%. In the other direction it is 2 of 4, or 50%. Confidence answers "I changed this, what else?", but it has a direction. One line between two files needs one number, so we use the Jaccard index.

Add the counting to the script:

```js [scripts/cochange.mjs]
// 2. Count the commits of each file and of each pair of files.
const existing = new Set(git('ls-tree -r -z --name-only --full-tree HEAD'))
const nameToday = new Map()
const changes = new Map()
const pairs = new Map()
for (const commit of commits) {
  const files = commit.files.map(({ path, from }) => ({
    path: nameToday.get(path) ?? path,
    from
  }))
  // Everything further down the log is older and uses the old name.
  for (const { path, from } of files) if (from) nameToday.set(from, path)
  if (files.length > maxFiles) continue

  const paths = [...new Set(files.map(({ path }) => path))]
    .filter((path) => existing.has(path))
    .sort()
  for (const [i, source] of paths.entries()) {
    changes.set(source, (changes.get(source) ?? 0) + 1)
    for (const target of paths.slice(i + 1)) {
      const id = `${source} + ${target}`
      if (!pairs.has(id)) pairs.set(id, { id, source, target, commits: [] })
      pairs.get(id).commits.push(commit)
    }
  }
}
```

The log runs from new to old. When the script meets a rename, it remembers today's name for the old path, and all earlier commits are counted for the file as it is called now. Files that no longer exist are dropped. A commit with more than 30 files, such as a formatting run, says little about any single pair and is ignored. Without that limit, a commit with 89 files, the largest in this history, would add up to 3,916 pairs.

The last part keeps pairs with at least 10 shared commits and a score of 20% or more:

```js [scripts/cochange.mjs]
// 3. Score the pairs and keep the strong ones.
const kept = [...pairs.values()]
  .map((pair) => {
    const shared = pair.commits.length
    const either = changes.get(pair.source) + changes.get(pair.target) - shared
    return { ...pair, score: Number((shared / either).toFixed(3)) }
  })
  .filter((pair) => pair.commits.length >= minShared && pair.score >= minScore)
  .sort((a, b) => b.score - a.score)
const graph = {
  pairs: kept.map((pair) => ({
    ...pair,
    commits: pair.commits.map(({ hash }) => hash)
  })),
  subjects: Object.fromEntries(
    kept.flatMap((pair) => pair.commits.map((c) => [c.hash, c.subject]))
  )
}
writeFileSync('src/graph.json', JSON.stringify(graph))
process.stdout.write(`${commits.length} commits, ${kept.length} pairs kept\n`)
```

Run it:

```sh
node scripts/cochange.mjs ../fastify
```

You should see `4563 commits, 47 pairs kept`, and a new file `src/graph.json`.

If your own project ends with `0 pairs kept`, its history is too short or too spread out for these limits. Lower `minShared` first, for example to 3, then `minScore`, and run the script again.

## 4. Check a few pairs by hand

Before drawing anything, check that the numbers are true. This lists the commits that two files share, using only git, in bash or zsh:

```sh
cd ../fastify
comm -12 \
  <(git log --no-merges --format=%h -- lib/warnings.js | sort) \
  <(git log --no-merges --format=%h -- docs/Reference/Warnings.md | sort) | wc -l
```

We did this for three pairs:

| Pair                                            | git alone | git with `--follow` | Script |
| ----------------------------------------------- | --------- | ------------------- | ------ |
| `lib/warnings.js`, `docs/Reference/Warnings.md` | 24        | 24                  | 24     |
| `coverage-nix.yml`, `coverage-win.yml`          | 26        | 26                  | 26     |
| `lib/errors.js`, `docs/Reference/Errors.md`     | 35        | 45                  | 43     |

The third row shows why renames matter. The docs page used to live at `docs/Errors.md`, and before that at `docs/Errros.md`. Add `--follow` before `--format` and git finds 45 shared commits. Two of them touched more than 30 files, so the script counts 43.

## 5. Draw the files

Go back to the project folder and replace `index.html`:

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <link rel="stylesheet" href="/src/style.css" />
    <title>Files that change together</title>
    <script type="module" src="/src/main.ts"></script>
  </head>
  <body>
    <main>
      <h1>Files that change together</h1>
      <label>
        Minimum strength
        <input
          id="strength"
          type="range"
          min="20"
          max="90"
          step="5"
          value="20"
        />
        <output id="count" for="strength"></output>
      </label>
      <div
        id="graph"
        role="img"
        aria-label="Files and their shared commits"
      ></div>
      <div id="pairs"></div>
    </main>
  </body>
</html>
```

The drawing goes into `src/co-change.ts`. Files become nodes and pairs become edges. They have no direction, so `directed: false` turns the arrowheads off.

```ts [src/co-change.ts]
import { detectCommunities } from '@graphspotlight/analytics'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  createSelectionState,
  type SelectionStateInput
} from '@graphspotlight/interactions'
import { createForceLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer, createAtlasTheme } from '@graphspotlight/renderer'
import graph from './graph.json'

interface Pair {
  id: string
  source: string
  target: string
  commits: string[]
  score: number
}
const pairs: Pair[] = graph.pairs
const subjects: Record<string, string> = graph.subjects
const paths = [...new Set(pairs.flatMap((pair) => [pair.source, pair.target]))]

// Use the file name, or 'folder/index.ts' if several files are called index.ts.
const lastParts = (path: string, count: number) =>
  path.split('/').slice(-count).join('/')
const names = paths.map((path) => lastParts(path, 1))
const labelOf = (path: string) => {
  const name = lastParts(path, 1)
  const isUnique = names.indexOf(name) === names.lastIndexOf(name)
  return isUnique ? name : lastParts(path, 2)
}

const find = <T extends HTMLElement>(id: string) =>
  document.querySelector<T>(`#${id}`)!
const groupColors = {
  light: ['#257de0', '#f47230', '#00b894'],
  dark: ['#338ced', '#e76624', '#00a888']
}

const renderer = new CanvasGraphRenderer<unknown, Pair>({
  labels: { avoidNodeOverlap: true, minZoom: 0 }
})
const engine = createGraphEngine<unknown, Pair>({
  graph: {
    nodes: paths.map((path) => ({ id: path, label: labelOf(path) })),
    edges: pairs.map((pair) => ({ ...pair, directed: false, data: pair }))
  },
  renderer,
  layout: createForceLayout({ spacing: 'labels' })
})
engine.mount(find('graph'))
```

Next come the colors and line widths. `detectCommunities` finds groups of files that are linked more strongly to each other than to the rest. We color the three largest groups with at least four files and leave the others plain. The width of a line follows its score.

```ts [src/co-change.ts]
// Color the groups of four or more files, always over all pairs.
const groups = detectCommunities(engine.snapshot(), {
  projection: 'undirected',
  weight: (edge) => edge.data?.score ?? 0
})
  .communities.filter(({ nodeIds }) => nodeIds.length >= 4)
  .sort((a, b) => b.nodeIds.length - a.nodeIds.length)

export function setMode(mode: 'light' | 'dark') {
  const { theme, interactionStyles } = createAtlasTheme(mode)
  engine.setTheme({ ...theme, node: { ...theme.node, radius: 9 } })
  engine.setInteractionStyles(interactionStyles)
  engine.setStyleRules({
    nodes: groups.slice(0, 3).map(({ nodeIds }, i) => ({
      id: `group-${i}`,
      when: (node) => nodeIds.includes(node.id),
      appearance: { node: { fill: groupColors[mode][i] } }
    })),
    edges: [
      {
        id: 'strength',
        appearance: (edge) => ({
          edge: { strokeWidth: 1 + 8 * (edge.data?.score ?? 0) }
        })
      }
    ]
  })
}
```

The end of the file arranges everything once:

```ts [src/co-change.ts]
// Arrange the files once. The slider only hides and shows them.
void engine.runLayout({ fitToView: { padding: 48 } })
```

`src/main.ts` starts it and follows the light or dark setting of the system:

```ts [src/main.ts]
import { setMode } from './co-change'

const dark = matchMedia('(prefers-color-scheme: dark)')
const update = () => setMode(dark.matches ? 'dark' : 'light')
dark.addEventListener('change', update)
update()
```

Last, `src/style.css`. This short version is enough:

```css
:root {
  color-scheme: light dark;
}

body {
  margin: 0;
  font:
    14px/1.45 system-ui,
    sans-serif;
}

main {
  display: grid;
  grid-template: auto auto 1fr / minmax(0, 1fr) 360px;
  gap: 12px;
  box-sizing: border-box;
  height: 100vh;
  padding: 12px;
}

h1,
label {
  grid-column: 1 / -1;
  margin: 0;
}

#graph {
  min-height: 0;
}

#pairs {
  position: relative;
  overflow: auto;
}

summary {
  overflow-wrap: anywhere;
}

@media (max-width: 700px) {
  main {
    grid-template: auto auto 3fr 2fr / minmax(0, 1fr);
  }
}
```

Run `npm run dev` and open the address it prints. You should see 49 files in small clusters, some joined by thick lines. A name is left out where it would cover something else. It appears when you zoom in or select the file. The list is empty and the slider does nothing yet. Your editor may flag two unused names, which the next step uses.

## 6. Show the commits behind a line

A line only says that two files changed together. The commit subjects often say why. Put this above the comment `// Arrange the files once`:

```ts [src/co-change.ts]
// The list next to the graph has one row per pair, strongest first.
const rows = pairs.map((pair) => {
  const row = document.createElement('details')
  const title = document.createElement('summary')
  title.textContent = `${pair.source} and ${pair.target}: ${pair.commits.length} commits, ${Math.round(pair.score * 100)}%`
  title.addEventListener('click', (event) => {
    event.preventDefault()
    select({ selectedEdgeIds: row.open ? [] : [pair.id] })
  })
  const list = document.createElement('ul')
  for (const hash of pair.commits) {
    const item = document.createElement('li')
    item.textContent = `${hash} ${subjects[hash]}`
    list.append(item)
  }
  row.append(title, list)
  return { pair, row }
})
find('pairs').append(...rows.map(({ row }) => row))

const strength = find<HTMLInputElement>('strength')
const minimum = () => Number(strength.value) / 100

let selection = createSelectionState()
function select(next: SelectionStateInput) {
  selection = createSelectionState(next)
  const [fileId] = selection.selectedNodeIds
  const [pairId] = selection.selectedEdgeIds
  const active = pairs.filter(({ id, source, target }) =>
    [id, source, target].some((key) => key === fileId || key === pairId)
  )
  engine.setInteractionState({
    ...selection,
    highlightedNodeIds: active.flatMap((pair) => [pair.source, pair.target]),
    highlightedEdgeIds: active.map(({ id }) => id)
  })
  for (const { pair, row } of rows) {
    const matches = !fileId || active.includes(pair)
    row.hidden = pair.score < minimum() || !matches
    row.open = pair.id === pairId
  }
}

attachGraphInput(find('graph'), engine, renderer, {
  tooltip: true,
  onSelectionChange(next) {
    select(next)
    const open = rows.find(({ row }) => row.open)
    find('pairs').scrollTop = open?.row.offsetTop ?? 0
  }
})
```

Each pair becomes a native `<details>` element. That gives you a list that works with the keyboard, which matters because lines on a canvas cannot be reached with Tab. The list and the graph share one selection: a click on a line opens its row, and opening a row highlights the line. A click on a file reduces the list to its pairs.

You should now be able to click the line between `Warnings.md` and `warnings.js` and read 24 commit subjects.

![The graph with the pair Warnings.md and warnings.js highlighted. The list on the right shows subjects such as "refactor!: remove FSTDEP025".](/blog/media/files-that-change-together/warnings.webp 'Most subjects are about adding or removing a deprecation code.')

## 7. Add the slider

The slider hides weaker pairs. If we rebuilt the graph for each value, every step would arrange the files anew and you would lose your place. View filters hide items and leave positions alone. Add this right below the previous block:

```ts [src/co-change.ts]
function filter() {
  const shown = pairs.filter(({ score }) => score >= minimum())
  const ids = new Set<unknown>(
    shown.flatMap(({ id, source, target }) => [id, source, target])
  )
  const predicate = ({ id }: { id: unknown }) => ids.has(id)
  engine.setViewFilters([
    { id: 'files', kind: 'node-filter', predicate },
    { id: 'pairs', kind: 'edge-filter', predicate }
  ])
  find('count').textContent = `${strength.value}%, ${shown.length} pairs`
  select({
    selectedNodeIds: selection.selectedNodeIds.filter((id) => ids.has(id)),
    selectedEdgeIds: selection.selectedEdgeIds.filter((id) => ids.has(id))
  })
}
strength.addEventListener('input', filter)
filter()
```

Set the slider to 40%. You should see 15 pairs, each file exactly where it was. The colors stay too, because the groups were computed once from all pairs.

## 8. Read the picture

Many pairs are what you would hope for: a source file and its test, or a type definition and its type test. The interesting ones have no import between them. In Fastify we looked at four:

- **`coverage-nix.yml` and `coverage-win.yml`, 93%.** Today these workflows differ in two lines, the name and the operating system. Half of their 26 shared commits are version bumps of GitHub actions.
- **`build-validation.js` and `config-validator.js`, 83%.** The first file generates the second.
- **`errors.js` and `Errors.md`, 36%.** A test reads the docs page and fails if an error code is missing. The link is real, and the project already guards it.
- **`warnings.js` and `Warnings.md`, 39%.** The same kind of link for deprecation codes. Of the 31 counted commits that changed the page, 24 also changed the code.

None of this means that something is wrong. The graph gives you a list of questions: could one file be generated, could a test guard the link, or is a note in the contributing guide enough?

## What this cannot tell you

- **Changing together is not the same as depending on each other.** Two files can share commits because the same release or the same habit touched both. Read the commits before you draw conclusions.
- **The merge style changes the result.** With squash merges, a whole pull request becomes one commit, so its files count as changed together. With many small commits, the same work is split up and pairs are missed. If your team uses merge commits, replace `--no-merges` with `--first-parent -m` to count each merge as one change. Don't compare scores between projects that work differently.
- **The thresholds are choices.** Ten commits and 20% suit this history of ten years. A young project needs lower values. New files rarely reach the minimum.
- **Renames are a guess.** Git detects them by similar content. A file that was split or rewritten loses its past.
- **Groups are a suggestion.** A different `seed` or a few more pairs can move a file to another group.

For a larger repository, raise the thresholds first. Several hundred lines are hard to read in any drawing. You can also limit the log to one folder: add ` -- packages/api` to the end of the `git log` command.

## Where to go next

Run the script on your own repository with `node scripts/cochange.mjs path/to/repo`. The page needs no changes. Two extensions that fit well:

- Compare the pairs with your import graph and show only those without an import. [Turn your data into a graph](/blog/turn-your-data-into-a-graph/) shows how to shape such a second source.
- Rank files by how many others they connect. The [analytics guide](/docs/guides/analytics.html) covers centrality and communities, and [filtered views](/docs/concepts/composable-views.html) explains the filters behind the slider.

GraphSpotlight is MIT-licensed and in public alpha, so APIs can change. That is why the versions above are pinned. The page was tested in Chromium, not with real screen readers.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
