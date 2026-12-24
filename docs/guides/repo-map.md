---
title: 'Map a GitHub Repository as a Graph in React'
description: See how a React example reads a public GitHub repository in the browser and draws its files, imports and the reach of a change.
---

# Map a GitHub repository

This React example shows the files of a repository as circles inside their
folders, how they import each other and what a change to one file could reach.

[Open the repository map](../../react/repo-map/index.html) or
[view its source](../../source/examples/react/repo-map/src/map-graph.tsx.html).

## Things to try

- Type `honojs/hono` or paste a GitHub link. A link to a folder, a branch or a
  single file works too.
- Click a circle. Files light up in the order in which a change would reach them.
- Click a folder to zoom in. File names appear when there is room.
- Choose an import cycle under **Worth a look** to see which files need each other.
- Choose **Open a folder** for code on your computer. It stays in your browser.
- Choose **Share** for a link, or for a badge that opens the map from a README.

## What the map shows

- A larger circle has more lines. The colors stand for folders.
- Imports are read from the text of each file. The map knows TypeScript,
  JavaScript, Vue, Svelte, Astro, Python, Go, Rust, Java, Kotlin, PHP, Ruby, C and
  C++. Imports that are put together while the code runs are missing.
- "Could notice" counts every file that imports the selected one, directly or
  through others. It is an upper limit, because a small change often stops earlier.
- Imports that only exist for the type checker do not count as cycles. Rust files
  are left out there too, because a Rust module and its parts always know each other.
- Tests, build output, vendored code and generated files are left out. The map says
  how many tests that are.
- One map holds up to 1,000 files. A larger repository opens with its largest folder
  that fits, and you can choose another one.

## How it works

| File                                                                            | What it does                                                     |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [`github.ts`](../../source/examples/react/repo-map/src/github.ts)               | Reads a public repository without an account                     |
| [`choose-files.ts`](../../source/examples/react/repo-map/src/choose-files.ts)   | Picks the code files and a folder that fits                      |
| [`imports.ts`](../../source/examples/react/repo-map/src/imports.ts)             | Finds imports and the files they point to                        |
| [`pack.ts`](../../source/examples/react/repo-map/src/pack.ts)                   | Places circles inside circles and routes lines along the folders |
| [`folders-layer.ts`](../../source/examples/react/repo-map/src/folders-layer.ts) | Draws the folders and their names in two canvas layers           |
| [`insights.ts`](../../source/examples/react/repo-map/src/insights.ts)           | Finds the reach of a change and import cycles                    |
| [`map-graph.tsx`](../../source/examples/react/repo-map/src/map-graph.tsx.html)  | Connects the data to the `Graph` component                       |

- `renderer.addLayer` puts your own drawing behind or above the graph. It moves with
  the camera and appears in the exported image.
- `edgeAnchors` returns points for each line. Lines that pass the same folders share
  a part of their way, which keeps more than a thousand of them readable.
- A selection changes only `highlight` and `styleRules`, so nothing moves.

## Data and privacy

The page starts with a saved map and contacts nobody. Once you type a repository or
open a shared link, your browser asks `api.github.com` for the list of files and
`raw.githubusercontent.com` for their content. GitHub allows 60 requests an hour
without an account. A map needs two of them, because the files themselves do not
count.

A folder from your computer is read in your browser and has no share link.

If your site sets a Content Security Policy, allow both addresses:

```text
connect-src 'self' https://api.github.com https://raw.githubusercontent.com
```
