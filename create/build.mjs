// Copies the starters of this repository into the package. Runs before packing.
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { templates } from './index.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
// What a contributor may have in a starter after running it there.
const local = new Set(['node_modules', 'dist', '.angular', 'package-lock.json'])

/** The part about StackBlitz and copying the folder is only true in the repository. */
export function readmeForApp(text) {
  const changed = text.replace(
    /\[Open it in StackBlitz\][\s\S]*?copy this folder and run:/,
    'Run it:'
  )
  if (changed === text) throw new Error('The README of a starter has changed.')
  return changed
}

export async function buildTemplates(output) {
  await rm(output, { recursive: true, force: true })
  for (const [name, { starter }] of Object.entries(templates)) {
    const source = path.join(root, 'examples/starters', starter)
    const target = path.join(output, name)
    for (const entry of await readdir(source))
      if (!local.has(entry))
        await cp(path.join(source, entry), path.join(target, entry), {
          recursive: true
        })
    const readme = path.join(target, 'README.md')
    await writeFile(readme, readmeForApp(await readFile(readme, 'utf8')))
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await buildTemplates(path.join(root, 'create/templates'))
  await cp(path.join(root, 'LICENSE'), path.join(root, 'create/LICENSE'))
}
