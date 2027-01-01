// Builds dist/site. The examples, docs, blog demos and Storybook only read the
// compiled packages, so they build side by side.
//
//   node scripts/build-site.mjs                   everything
//   node scripts/build-site.mjs --without-checks  only what the site consists of
//   node scripts/build-site.mjs --only-checks     the rest, from built packages
//
// Pull requests build the site in several jobs and run the checks in one.
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { parseArgs } from 'node:util'

const { values: options } = parseArgs({
  options: {
    'without-checks': { type: 'boolean', default: false },
    'only-checks': { type: 'boolean', default: false }
  }
})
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

/** Splits a script into its steps, whose last ones make the output. */
function splitSteps(name, outputs) {
  const steps = scripts[name].split(' && ')
  return [steps.slice(0, -outputs), steps.slice(-outputs)]
}
const [docsChecks, docsOutput] = splitSteps('docs:build', 2)
// Storybook is generated first. Then its type check and its build can overlap.
const [[generate, ...storybookChecks], storybookOutput] = splitSteps(
  'storybook:build:compiled',
  2
)
const checkStorybook = () =>
  Promise.all(storybookChecks.map((step) => run(step, step)))
const checks = [
  ...docsChecks.map((step) => () => run(step, step)),
  () => run('test:recovery:unit')
]

if (options['only-checks']) {
  process.env.GRAPHORA_PACKAGES_BUILT = '1'
  await inParallel([
    async () => {
      await run(generate, generate)
      await checkStorybook()
    },
    ...checks
  ])
  process.exit()
}

await run('clean')
await run('build')
// Nothing below may clean or compile the packages while others read them.
process.env.GRAPHORA_PACKAGES_BUILT = '1'
const withChecks = !options['without-checks']
// The longest builds start first, so that none is left running alone.
await inParallel([
  async () => {
    await run(generate, generate)
    await Promise.all([
      run('storybook:build', storybookOutput.join(' && ')),
      withChecks && checkStorybook()
    ])
  },
  () => run('docs:build', docsOutput.join(' && ')),
  () =>
    run(
      'vue-2.7-preview',
      'node scripts/check-vue27-consumer.mjs --build-preview'
    ),
  () => run('blog:build:demos'),
  ...examples.map((example) => () => run(...example)),
  ...(withChecks ? checks : [])
])
await run('assemble', 'node scripts/assemble-site.mjs')
await run('site:check')

async function inParallel(tasks) {
  const queue = [...tasks]
  try {
    await Promise.all(
      Array.from({ length: Math.min(availableParallelism(), 8) }, async () => {
        for (let task = queue.shift(); task; task = queue.shift()) await task()
      })
    )
  } catch (error) {
    queue.length = 0
    for (const child of running) child.kill()
    throw error
  }
}
