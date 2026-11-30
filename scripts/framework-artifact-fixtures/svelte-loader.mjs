import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { compile } from 'svelte/compiler'

// Compile the component in place so its relative and package imports resolve
// from the installed adapter that exports it.
export async function load(url, context, nextLoad) {
  if (!url.endsWith('.svelte')) return nextLoad(url, context)
  const filename = fileURLToPath(url)
  const source = await readFile(filename, 'utf8')
  const { js } = compile(source, { filename, generate: 'server' })
  return { format: 'module', shortCircuit: true, source: js.code }
}
