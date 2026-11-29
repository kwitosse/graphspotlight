import { build } from 'esbuild'
import { access, readFile, rm, writeFile } from 'node:fs/promises'

await access('src/main.tsx')
await rm('dist', { recursive: true, force: true })
await build({
  entryPoints: ['src/main.tsx'],
  outdir: 'dist',
  bundle: true,
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' }
})
const styles = await access('dist/main.css').then(
  () => true,
  () => false
)
let html = (await readFile('index.html', 'utf8')).replace(
  '/src/main.tsx',
  './main.js'
)
if (styles)
  html = html.replace(
    '</head>',
    '<link rel="stylesheet" href="./main.css"></head>'
  )
await writeFile('dist/index.html', html)
