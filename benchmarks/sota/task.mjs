// Runs one task from a JSON argument and prints its result as JSON. Each task
// has its own process, so that memory, caches and crashes stay apart.
import process from 'node:process'

const { task, ...options } = JSON.parse(process.argv[2])
try {
  const { run } = await import(`./tasks/${task}.mjs`)
  const result = await run(options)
  process.stdout.write(`\n@@${JSON.stringify(result)}\n`, () => process.exit(0))
} catch (error) {
  process.stderr.write(`${error?.stack ?? error}\n`)
  process.exit(1)
}
