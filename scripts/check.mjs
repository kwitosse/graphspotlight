// Runs every local check a pull request needs: pnpm check
//
// The checks change no tracked files. All of them run even if one fails, so one
// run shows everything there is to fix. The browser tests, the site build and
// the benchmarks run on the pull request.
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import console from 'node:console'
import { existsSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const shownLines = 80

// Tests run before the type check, because `tsc -b` can replace files that the
// Angular and Svelte compilers wrote.
const checks = [
  { command: 'pnpm format', fix: 'pnpm format:write' },
  { command: 'pnpm lint' },
  { command: 'pnpm api:check', fix: 'pnpm api:update' },
  { command: 'pnpm docs:agents:check', fix: 'pnpm docs:agents' },
  { command: 'pnpm docs:search:check', fix: 'pnpm docs:search' },
  {
    command:
      'node examples/vanilla/documentation-references/scripts/dataset.mjs --check',
    fix: 'node examples/vanilla/documentation-references/scripts/dataset.mjs && pnpm format:write'
  },
  { command: 'pnpm docs:examples:check' },
  { command: 'pnpm test' },
  { command: 'pnpm typecheck' }
]

function run(command) {
  const started = Date.now()
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd: root,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const output = []
    child.stdout.on('data', (chunk) => output.push(chunk))
    child.stderr.on('data', (chunk) => output.push(chunk))
    child.on('close', (code) => {
      const seconds = Math.round((Date.now() - started) / 1000)
      console.log(
        `${code === 0 ? 'ok    ' : 'FAILED'} ${command} (${seconds} s)`
      )
      if (code !== 0) {
        const lines = Buffer.concat(output).toString().trimEnd().split('\n')
        if (lines.length > shownLines)
          console.log(`... last ${shownLines} of ${lines.length} lines`)
        console.log(lines.slice(-shownLines).join('\n') + '\n')
      }
      resolve(code === 0)
    })
  })
}

if (
  !existsSync(new URL('../examples/geo-maplibre/node_modules', import.meta.url))
) {
  console.error(
    'The map example has no dependencies yet. Run this once, then try again:\n' +
      '  pnpm --dir examples/geo-maplibre install --frozen-lockfile'
  )
  process.exit(1)
}

if (!(await run('pnpm build'))) {
  console.error('The build failed, so the other checks did not run.')
  process.exit(1)
}

const failed = []
for (const check of checks) if (!(await run(check.command))) failed.push(check)

if (failed.length === 0) console.log('\nAll checks passed.')
else {
  console.error(`\n${failed.length} of ${checks.length} checks failed:`)
  for (const { command, fix } of failed)
    console.error(`  ${command}` + (fix ? `\n    to update: ${fix}` : ''))
  process.exitCode = 1
}
