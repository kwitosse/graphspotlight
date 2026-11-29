import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import {
  copyFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'
import { withPackedConsumer } from '../scripts/packed-consumer.mjs'

it('rejects a missing SDK tarball before installing a prepacked consumer', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'missing-sdk-tarball-'))
  try {
    await expect(
      withPackedConsumer(
        process.cwd(),
        () => {
          throw new Error('Unexpected consumer installation')
        },
        { sdkTarballDirectory: directory }
      )
    ).rejects.toThrow(/Missing SDK tarballs:.*@graphspotlight\/angular/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

it('rejects a broken Svelte public export even when the component file still ships', async () => {
  const consumer = await mkdtemp(path.join(tmpdir(), 'svelte-artifact-export-'))
  try {
    const modules = path.join(consumer, 'node_modules')
    const binding = path.join(modules, '@graphspotlight/svelte')
    await mkdir(binding, { recursive: true })
    await symlink(
      realpathSync('node_modules/svelte'),
      path.join(modules, 'svelte'),
      'dir'
    )
    for (const name of ['svelte.mjs', 'svelte-loader.mjs'])
      await copyFile(
        path.join('scripts/framework-artifact-fixtures', name),
        path.join(consumer, name)
      )
    await writeFile(
      path.join(binding, 'package.json'),
      JSON.stringify({ type: 'module', exports: { '.': './index.js' } })
    )
    await writeFile(
      path.join(binding, 'Graph.svelte'),
      '<script>let { ariaLabel } = $props()</script><div aria-label={ariaLabel}></div>'
    )
    const entry = path.join(binding, 'index.js')
    const run = () =>
      spawnSync(process.execPath, ['svelte.mjs'], {
        cwd: consumer,
        encoding: 'utf8',
        timeout: 10_000,
        env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
      })

    await writeFile(entry, "export { default as Graph } from './Graph.svelte'")
    const working = run()
    expect(working.status, working.stderr).toBe(0)
    expect(JSON.parse(working.stdout).compiledServerRender).toBe('passed')

    await writeFile(entry, "export { default as Broken } from './Graph.svelte'")
    const broken = run()
    expect(broken.status).toBe(1)
    expect(broken.stderr).toContain('@graphspotlight/svelte must export Graph')
  } finally {
    await rm(consumer, { recursive: true, force: true })
  }
}, 30_000)
