import { execFile } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error A script without types.
import { buildTemplates } from '../create/build.mjs'
// @ts-expect-error A script without types.
import { createApp, packageName, templates } from '../create/index.mjs'

const execute = promisify(execFile)
let space: string
let source: string

beforeAll(async () => {
  space = await mkdtemp(path.join(tmpdir(), 'create-graphspotlight-'))
  source = path.join(space, 'templates')
  await buildTemplates(source)
})
afterAll(() => rm(space, { recursive: true, force: true }))

describe('npm create graphspotlight', () => {
  it('has a template for every starter', async () => {
    const starters = Object.values(
      templates as Record<string, { starter: string }>
    ).map(({ starter }) => starter)
    expect(starters.sort()).toEqual(await readdir('examples/starters'))
  })

  it.each(Object.keys(templates))('writes the %s app', async (template) => {
    const folder = path.join(space, `My ${template}`)
    await createApp({ folder, template, source })
    const app = JSON.parse(
      await readFile(path.join(folder, 'package.json'), 'utf8')
    )
    expect(app.name).toBe(`my-${template}`)
    expect(app.scripts.dev).toBeTruthy()
    const { guide } = templates[template]
    expect(Object.keys(app.dependencies)).toContain(`@graphspotlight/${guide}`)
    expect(await readFile(path.join(folder, 'AGENTS.md'), 'utf8')).toContain(
      `node_modules/@graphspotlight/${guide}/GUIDE.md`
    )
    expect(await readFile(path.join(folder, '.gitignore'), 'utf8')).toContain(
      'node_modules/'
    )
    const readme = await readFile(path.join(folder, 'README.md'), 'utf8')
    expect(readme).toContain('npm install')
    expect(readme).not.toMatch(/StackBlitz|copy this folder/)
  })

  it('keeps a folder that has files', async () => {
    const folder = path.join(space, 'used')
    await mkdir(folder)
    await writeFile(path.join(folder, 'notes.txt'), 'mine')
    await expect(
      createApp({ folder, template: 'react', source })
    ).rejects.toThrow('not empty')
    expect(await readdir(folder)).toEqual(['notes.txt'])
  })

  it('makes a package name from any folder', () => {
    expect(packageName('apps/Über Graph!')).toBe('ber-graph')
    expect(packageName('_x')).toBe('x')
    expect(packageName('§')).toBe('my-graph')
  })

  it('starts through a link and explains what is missing without a terminal', async () => {
    const link = path.join(space, 'create-graphspotlight')
    await symlink(path.resolve('create/index.mjs'), link)
    const help = await execute(process.execPath, [link, '--help'])
    expect(help.stdout).toContain('--template <name>')
    for (const args of [
      [],
      ['my-graph'],
      ['my-graph', 'vue'],
      ['x', '--nope'],
      ['x', '--template', 'ember']
    ])
      await expect(
        execute(process.execPath, [link, ...args], { cwd: space })
      ).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringMatching(/react, vue, svelte, angular, typescript/)
      })
  })
})
