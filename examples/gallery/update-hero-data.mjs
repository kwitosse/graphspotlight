// Writes src/hero-packages.json: the packages that `npm install jest` brings
// along, placed around jest. Run it from the repository root:
// node examples/gallery/update-hero-data.mjs
import { Buffer } from 'node:buffer'
import console from 'node:console'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'

const explorer = fileURLToPath(
  new URL('../react/npm-explorer/src/', import.meta.url)
)
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './registry'\nexport * from './resolve'",
    resolveDir: explorer
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'es2023',
  tsconfigRaw: {},
  write: false
})
const { createRegistry, resolveTree } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
)
const tree = await resolveTree(createRegistry(), 'jest', 'latest')
if (tree.cut) throw new Error('The dependency tree is incomplete')

const order = new Map(tree.packages.map(({ id }, index) => [id, index]))
const edges = []
const seen = new Set()
for (const { source, target } of tree.requirements) {
  const edge = [order.get(source), order.get(target)]
  if (edge[0] === edge[1] || seen.has(edge.join())) continue
  seen.add(edge.join())
  edges.push(edge)
}

// The way to a package: the first one that asked for it, one level closer.
const depths = tree.packages.map(({ depth }) => depth)
const parents = tree.packages.map((_, index) =>
  index === 0
    ? -1
    : edges.find(
        ([source, target]) =>
          target === index && depths[source] === depths[index] - 1
      )[0]
)
const children = parents.map(() => [])
parents.forEach((parent, index) => parent >= 0 && children[parent].push(index))

// Every package owns a slice of the circle, as wide as its followers need.
const leaves = parents.map(() => 1)
for (let index = parents.length - 1; index > 0; index--) {
  if (children[index].length)
    leaves[index] = children[index].reduce((sum, at) => sum + leaves[at], 0)
}
leaves[0] = children[0].reduce((sum, at) => sum + leaves[at], 0)
const angles = parents.map(() => 0)
function place(index, from) {
  let at = from
  // Wide slices sit between narrow ones, so the circle fills evenly.
  const sorted = [...children[index]].sort((a, b) => leaves[b] - leaves[a])
  const mixed = sorted.filter((_, i) => i % 2 === 0)
  mixed.push(...sorted.filter((_, i) => i % 2 === 1).reverse())
  for (const child of mixed) {
    angles[child] = (at + leaves[child] / 2) / leaves[0]
    place(child, at)
    at += leaves[child]
  }
}
place(0, 0)

await writeFile(
  new URL('src/hero-packages.json', import.meta.url),
  JSON.stringify({
    date: new Date().toISOString().slice(0, 10),
    // name, version, level, turn (0 to 1), the package that leads to it
    packages: tree.packages.map(({ name, version, depth }, index) => [
      name,
      version,
      depth,
      Math.round(angles[index] * 1e4) / 1e4,
      parents[index]
    ]),
    edges
  }) + '\n'
)
console.log(`${tree.root}: ${tree.packages.length} packages`)
