// Bundles the smallest interactive graph per library and reports its weight.
// Usage: node sizes.mjs [--out sizes.json]
// The trial installs stay in the system's temporary folder.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { brotliCompressSync, gzipSync } from 'node:zlib'

import { build } from 'esbuild'

import { parseOptions, root } from './browser.mjs'

const options = parseOptions({ out: 'sizes.json' })
const react = ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client']

// Each entry draws a graph that a visitor can pan and zoom, nothing more.
const entries = {
  'graphspotlight (React)': {
    packages: ['@graphspotlight/react'],
    external: react,
    code: `export { Graph } from '@graphspotlight/react'`
  },
  'graphspotlight SlimGraph (React)': {
    packages: ['@graphspotlight/react'],
    external: react,
    code: `export { SlimGraph } from '@graphspotlight/react'`
  },
  'graphspotlight (no framework)': {
    packages: [
      '@graphspotlight/engine',
      '@graphspotlight/renderer',
      '@graphspotlight/interactions'
    ],
    code: `export { createGraphEngine } from '@graphspotlight/engine'
      export { CanvasGraphRenderer } from '@graphspotlight/renderer'
      export { attachGraphInput } from '@graphspotlight/interactions'`
  },
  'react-flow (React)': {
    packages: ['@xyflow/react'],
    external: react,
    code: `import '@xyflow/react/dist/style.css'
      export { ReactFlow } from '@xyflow/react'`
  },
  cytoscape: {
    packages: ['cytoscape'],
    code: `export { default } from 'cytoscape'`
  },
  'sigma + graphology': {
    packages: ['sigma', 'graphology'],
    code: `export { default as Graph } from 'graphology'
      export { default as Sigma } from 'sigma'`
  }
}

const { dependencies } = JSON.parse(
  readFileSync(path.join(root, 'package.json'))
)
const report = {}
for (const [name, entry] of Object.entries(entries)) {
  const { outputFiles, metafile } = await build({
    stdin: { contents: entry.code, resolveDir: root },
    bundle: true,
    splitting: true,
    metafile: true,
    minify: true,
    write: false,
    outdir: 'out',
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    legalComments: 'none',
    external: entry.external ?? [],
    logLevel: 'error'
  })
  const first = firstDownload(metafile)
  const measureAll = (files) => (measure) =>
    files.reduce((total, file) => total + measure(file.contents), 0)
  const sum = measureAll(
    outputFiles.filter((file) => first.has(path.relative(root, file.path)))
  )
  const gzip = (bytes) => gzipSync(bytes, { level: 9 }).length
  report[name] = {
    minifiedBytes: sum((bytes) => bytes.length),
    gzipBytes: sum(gzip),
    brotliBytes: sum((bytes) => brotliCompressSync(bytes).length),
    laterGzipBytes: measureAll(outputFiles)(gzip) - sum(gzip),
    alsoNeeds: entry.external ? 'react and react-dom' : null,
    ...install(entry.packages)
  }
}
writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`)
process.stdout.write(
  `${'library'.padEnd(32)}min KB  gzip KB  brotli KB  later gzip KB  packages  on disk MB\n`
)
for (const [name, row] of Object.entries(report))
  process.stdout.write(
    name.padEnd(32) +
      (row.minifiedBytes / 1000).toFixed(0).padStart(6) +
      (row.gzipBytes / 1000).toFixed(1).padStart(9) +
      (row.brotliBytes / 1000).toFixed(1).padStart(11) +
      (row.laterGzipBytes / 1000).toFixed(1).padStart(15) +
      String(row.packages).padStart(10) +
      (row.diskBytes / 1e6).toFixed(1).padStart(12) +
      '\n'
  )

/**
 * Lists the files a page loads before the graph can start: the entry, its
 * styles and everything imported statically. Code behind `import()` counts as
 * "later".
 */
function firstDownload({ outputs }) {
  const files = new Set(
    Object.keys(outputs).filter(
      (file) => outputs[file].entryPoint === '<stdin>' || file.endsWith('.css')
    )
  )
  for (const file of files)
    for (const { path: imported, kind, external } of outputs[file].imports)
      if (kind === 'import-statement' && !external) files.add(imported)
  return files
}

/** Installs the packages alone and counts what arrives, React excluded. */
function install(names) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'library-size-'))
  writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({
      private: true,
      dependencies: Object.fromEntries(
        names.map((name) => [name, dependencies[name]])
      )
    })
  )
  const npm = spawnSync(
    'npm',
    ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: directory, encoding: 'utf8' }
  )
  if (npm.status !== 0) throw new Error(npm.stderr)
  const tree = JSON.parse(
    readFileSync(path.join(directory, 'package-lock.json'))
  ).packages
  const folders = Object.keys(tree).filter(
    (key) => key !== '' && !tree[key].peer
  )
  const du = spawnSync('du', ['-sk', ...folders], {
    cwd: directory,
    encoding: 'utf8'
  })
  const kilobytes = du.stdout
    .trim()
    .split('\n')
    .map((line) => parseInt(line))
  return {
    packages: folders.length,
    diskBytes: kilobytes.reduce((total, value) => total + value * 1024, 0)
  }
}
