// Builds dist/site. The examples, docs, blog demos and Storybook only read the
// compiled packages, so they build side by side.
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { scripts } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
)
const running = new Set()

function run(name, command = scripts[name]) {
  if (!command) throw new Error('Unknown package script: ' + name)
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      cwd: root,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    running.add(child)
    const output = []
    child.stdout.on('data', (chunk) => output.push(chunk))
    child.stderr.on('data', (chunk) => output.push(chunk))
    child.on('error', reject)
    child.on('close', (code, signal) => {
      running.delete(child)
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      // Print each log in one piece, because the builds overlap.
      process.stdout.write(`\n> ${name} (${seconds} s)\n`)
      process.stdout.write(Buffer.concat(output))
      if (code === 0) resolve()
      else reject(new Error(`${name} failed with ${signal ?? 'exit ' + code}`))
    })
  })
}

const compile = 'pnpm build'
const [first, ...steps] = scripts['examples:build'].split(' && ')
if (first !== compile)
  throw new Error('examples:build must start with ' + compile)
const examples = steps.map((step) => {
  const name = step.replace(/^pnpm /, '')
  const command = scripts[name]
  // The packages are compiled once, before anything reads them.
  return [
    name,
    command?.startsWith(compile + ' && ')
      ? command.slice(compile.length + 4)
      : command
  ]
})

await run('clean')
await run('build')
// Nothing below may clean or compile the packages while others read them.
process.env.GRAPHORA_PACKAGES_BUILT = '1'
// The longest builds start first, so that none is left running alone.
const queue = [
  ['docs:build'],
  ['storybook:build:compiled'],
  ['vue-2.7-preview', 'node scripts/check-vue27-consumer.mjs --build-preview'],
  ['blog:build:demos'],
  ...examples,
  ['test:recovery:unit']
]
try {
  await Promise.all(
    Array.from({ length: Math.min(availableParallelism(), 8) }, async () => {
      for (let task = queue.shift(); task; task = queue.shift())
        await run(...task)
    })
  )
} catch (error) {
  queue.length = 0
  for (const child of running) child.kill()
  throw error
}
await run('assemble', 'node scripts/assemble-site.mjs')
await run('site:check')
