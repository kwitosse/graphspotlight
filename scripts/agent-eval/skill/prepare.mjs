// Creates one app folder per run, with the skill where assistants look for it.
//   node scripts/agent-eval/skill/prepare.mjs <empty folder> [runs]
import { execFile } from 'node:child_process'
import { cp, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { promisify } from 'node:util'
import { tasks } from './tasks.mjs'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../../', import.meta.url))
const [folder, runs = '3'] = process.argv.slice(2)
if (!folder) throw new Error('Name an empty folder.')
const output = path.resolve(folder)
await mkdir(output)

for (const template of ['react-ts', 'vanilla-ts']) {
  const args = ['create', '-y', 'vite@latest', template, '--']
  await execute('npm', [...args, '--template', template, '--no-interactive'], {
    cwd: output
  })
  await execute('npm', ['install', '--no-audit', '--no-fund'], {
    cwd: path.join(output, template)
  })
}
for (const [name, { template, data, prompt }] of Object.entries(tasks))
  for (let run = 1; run <= Number(runs); run++) {
    const app = path.join(output, `${name}-${run}`)
    await cp(path.join(output, template), app, {
      recursive: true,
      verbatimSymlinks: true
    })
    for (const [file, value] of Object.entries(data))
      await writeFile(
        path.join(app, 'src', file),
        JSON.stringify(value, null, 2) + '\n'
      )
    await cp(
      path.join(root, 'skills/graphspotlight'),
      path.join(app, '.claude/skills/graphspotlight'),
      { recursive: true }
    )
    await writeFile(path.join(app, 'TASK.md'), prompt + '\n')
  }
