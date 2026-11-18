import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const example = fileURLToPath(new URL('..', import.meta.url))
const repository = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: example,
  encoding: 'utf8',
  maxBuffer: 4096
}).trim()
const sourcePath = 'graph-library/examples/geo-maplibre'
const licensePath = 'graph-library/LICENSE'
const git = (args, options = {}) =>
  execFileSync('git', args, {
    cwd: repository,
    maxBuffer: 1024 * 1024,
    ...options
  })
if (process.argv.length !== 2)
  throw Error('Source packaging takes no path arguments.')
// HEAD must describe the exact workspace compiled immediately before this step.
// Untracked files are excluded by git archive, including local dependency links.
if (
  git(
    [
      'status',
      '--porcelain',
      '--untracked-files=no',
      '--',
      sourcePath,
      licensePath
    ],
    { encoding: 'utf8' }
  ).trim()
)
  throw Error(
    'Commit tracked geographic example and license changes before building its source archive.'
  )
const files = git(['ls-files', '-z', '--', sourcePath, licensePath], {
  encoding: 'utf8'
})
  .split('\0')
  .filter(Boolean)
if (
  !files.includes(licensePath) ||
  !files.includes(`${sourcePath}/shared/app.ts`)
)
  throw Error('Complete tracked example and license are required.')
if (
  files.some((name) =>
    name
      .split('/')
      .some((part) =>
        ['node_modules', 'dist', 'test-results', 'playwright-report'].includes(
          part
        )
      )
  )
)
  throw Error(
    'Generated output or dependencies cannot enter the source archive.'
  )
const bytes = git(
  ['archive', '--format=tar', 'HEAD', '--', sourcePath, licensePath],
  { maxBuffer: 16 * 1024 * 1024 }
)
const destination = fileURLToPath(
  new URL('../../../dist/examples/geo-maplibre/source.tar', import.meta.url)
)
await mkdir(path.dirname(destination), { recursive: true })
await writeFile(destination, bytes)
process.stdout.write(
  `Packaged complete geographic example source: ${bytes.length} bytes.\n`
)
