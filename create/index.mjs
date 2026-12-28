#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { parseArgs } from 'node:util'

/** `starter` is the folder in examples/starters, `guide` the package with GUIDE.md. */
export const templates = {
  react: { starter: 'react', guide: 'react' },
  vue: { starter: 'vue', guide: 'vue' },
  svelte: { starter: 'svelte', guide: 'svelte' },
  angular: { starter: 'angular', guide: 'angular' },
  typescript: { starter: 'vanilla', guide: 'engine' }
}
const names = Object.keys(templates)

const usage = `Usage: npm create graphspotlight@latest <folder> -- --template <name>

Templates: ${names.join(', ')}

Example: npm create graphspotlight@latest my-graph -- --template vue`

/** A problem that the person can fix, shown without a stack trace. */
export class UsageError extends Error {}

/** A folder name as a valid npm package name. */
export const packageName = (folder) =>
  path
    .basename(path.resolve(folder))
    .toLowerCase()
    .replace(/[^a-z0-9._~-]+/g, '-')
    .replace(/^[._-]+|-+$/g, '') || 'my-graph'

/** Writes the app and returns its folder. Never changes a folder with files. */
export async function createApp({
  folder,
  template,
  source = fileURLToPath(new URL('templates/', import.meta.url))
}) {
  if (!Object.hasOwn(templates, template))
    throw new UsageError(
      `There is no template "${template}". Choose one of: ${names.join(', ')}.`
    )
  const target = path.resolve(folder)
  const present = await readdir(target).catch((error) => {
    if (error.code === 'ENOENT') return []
    if (error.code === 'ENOTDIR')
      throw new UsageError(`${folder} is a file. Choose another folder.`)
    throw error
  })
  if (present.some((entry) => entry !== '.git'))
    throw new UsageError(`${folder} is not empty. Choose another folder.`)

  await mkdir(target, { recursive: true })
  await cp(path.join(source, template), target, { recursive: true })
  const manifest = path.join(target, 'package.json')
  const app = JSON.parse(await readFile(manifest, 'utf8'))
  app.name = packageName(target)
  await writeFile(manifest, JSON.stringify(app, null, 2) + '\n')
  // npm leaves a .gitignore out of a package, so it is written here.
  await writeFile(
    path.join(target, '.gitignore'),
    'node_modules/\ndist/\n.angular/\n*.local\n'
  )
  // Coding assistants read these files by themselves.
  await writeFile(
    path.join(target, 'AGENTS.md'),
    `Before you write GraphSpotlight code, read the rules and the matching recipes in
node_modules/@graphspotlight/${templates[template].guide}/GUIDE.md. They belong to the installed version.
`
  )
  await writeFile(path.join(target, 'CLAUDE.md'), '@AGENTS.md\n')
  return target
}

/** Asks only for what is missing, and only a person at a terminal. */
async function ask({ folder, template }) {
  if (folder && template) return { folder, template }
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new UsageError(`Name a folder and a template.\n\n${usage}`)
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout
  })
  // Ctrl+C or Ctrl+D ends the questions without a stack trace.
  prompt.on('close', () => process.exit(1))
  folder ||= (await prompt.question('Folder (my-graph): ')).trim() || 'my-graph'
  while (!Object.hasOwn(templates, template ?? ''))
    template =
      (
        await prompt.question(`Template: ${names.join(', ')} (react): `)
      ).trim() || 'react'
  prompt.removeAllListeners('close')
  prompt.close()
  return { folder, template }
}

export async function main(args) {
  let parsed
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        template: { type: 'string', short: 't' },
        help: { type: 'boolean', short: 'h' }
      }
    })
  } catch (error) {
    throw new UsageError(`${error.message}\n\n${usage}`)
  }
  if (parsed.values.help) return void process.stdout.write(usage + '\n')
  if (parsed.positionals.length > 1)
    throw new UsageError(
      `Expected one folder, got: ${parsed.positionals.join(' ')}. npm needs "--" before --template.\n\n${usage}`
    )
  const { folder, template } = await ask({
    folder: parsed.positionals[0],
    template: parsed.values.template
  })
  const target = await createApp({ folder, template })
  const manager = /^(pnpm|yarn|bun)\//.exec(
    process.env.npm_config_user_agent ?? ''
  )?.[1]
  const run = manager ?? 'npm'
  const shown = path.relative('', target)
  const enter = shown && `  cd ${/\s/.test(shown) ? `"${shown}"` : shown}\n`
  process.stdout.write(`Created ${shown || 'the app in this folder'}. Next:

${enter}  ${run} install
  ${run} run dev

Your nodes and edges go into ${template === 'angular' ? 'src/app/graph.ts' : 'src/graph.ts'}.
`)
}

// npm starts this file through a link, so compare the real paths.
const started = process.argv[1]
if (started && import.meta.url === pathToFileURL(realpathSync(started)).href)
  await main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(
      (error instanceof UsageError ? error.message : error.stack) + '\n'
    )
    process.exitCode = 1
  })
