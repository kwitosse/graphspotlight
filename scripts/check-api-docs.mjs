import { spawnSync } from 'node:child_process'
import process from 'node:process'

const generated = spawnSync('pnpm', ['docs:api'], { stdio: 'inherit' })
if (generated.error) throw generated.error
if (generated.status !== 0) process.exit(generated.status ?? 1)

const checked = spawnSync(
  'git',
  [
    'diff',
    '--exit-code',
    '--',
    'docs/api/reference',
    'docs/api/README.md',
    'typedoc.json',
    'package.json',
    'pnpm-lock.yaml'
  ],
  { stdio: 'inherit' }
)
if (checked.error) throw checked.error
process.exit(checked.status ?? 1)
