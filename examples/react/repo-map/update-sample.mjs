// Saves a map of this repository, so that the page starts without a request:
// node examples/react/repo-map/update-sample.mjs
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import { statSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import { format } from 'prettier'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
// The commit has to be on GitHub, because the page links to its files.
const commit = git('merge-base', 'HEAD', 'origin/main')
const server = await createServer({
  configFile: false,
  root,
  logLevel: 'error',
  server: { middlewareMode: true }
})
const load = (name) =>
  server.ssrLoadModule(`/examples/react/repo-map/src/${name}.ts`)
const { chooseFiles } = await load('choose-files')
const { createMap } = await load('map')
await server.close()

const show = (path) =>
  execFileSync('git', ['show', `${commit}:${path}`], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1e8
  })
const entries = git('ls-tree', '-r', '-l', '-z', commit)
  .split('\0')
  .filter(Boolean)
  .map((line) => {
    const [about, path] = line.split('\t')
    return { path, size: Number(about.split(/\s+/)[3]) || 0 }
  })
const choice = chooseFiles(entries, 'packages')
const texts = new Map(
  [...choice.code, ...choice.settings].map(({ path }) => [path, show(path)])
)
const map = createMap(
  { name: 'kwitosse/graphspotlight', commit, cut: false },
  choice,
  texts
)
const target = new URL('src/sample.json', import.meta.url)
const date = git('show', '-s', '--format=%cs', commit)
const paths = map.files.map(({ path }) => path)
await writeFile(
  target,
  await format(
    JSON.stringify({
      date,
      ...map,
      files: map.files.map(({ path, lines, language }) => [
        path,
        lines,
        language
      ]),
      imports: map.imports.map(({ source, target, typeOnly }) => [
        paths.indexOf(source),
        paths.indexOf(target),
        typeOnly ? 1 : 0
      ])
    }),
    { parser: 'json' }
  )
)
console.log(
  `${map.files.length} files, ${map.imports.length} imports, ${statSync(target).size} bytes`
)
