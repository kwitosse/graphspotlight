/* global navigator */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import { preview } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const files = ['dependency-schedule.tsx', 'team-lanes.ts', 'temporal-window.ts']
const site = await preview({
  configFile: false,
  root,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false }
})
try {
  const origin = 'http://127.0.0.1:' + site.httpServer.address().port
  const browser = await chromium.launch({
    executablePath: process.env.GRAPHORA_CHROMIUM
  })
  try {
    const context = await browser.newContext({
      viewport: { width: 320, height: 844 },
      permissions: ['clipboard-read', 'clipboard-write']
    })
    const page = await context.newPage()
    await page.goto(
      origin +
        '/storybook/iframe.html?id=dependency-schedule--edit-review-input'
    )
    const copied = new Map()
    for (const file of files) {
      const panel = page
        .locator('details')
        .filter({ has: page.getByText(file, { exact: true }) })
      await panel.locator('summary').click()
      await panel.getByRole('button', { name: 'Copy code' }).click()
      await expect(panel.getByRole('status')).toHaveText('Copied.')
      const source = await page.evaluate(() => navigator.clipboard.readText())
      assert.equal(
        source,
        await readFile(path.join(root, 'examples/shared', file), 'utf8'),
        file
      )
      copied.set(file, source)
      await panel.locator('summary').click()
    }
    await withPackedConsumer(
      root,
      async ({ consumer, run, installation }) => {
        for (const [file, source] of copied)
          await writeFile(path.join(consumer, file), source)
        run(
          process.execPath,
          [
            'node_modules/typescript/bin/tsc',
            '--strict',
            '--skipLibCheck',
            '--noEmit',
            '--module',
            'NodeNext',
            '--target',
            'ES2022',
            '--jsx',
            'react-jsx',
            'dependency-schedule.tsx'
          ],
          consumer
        )
        const bundle = await build({
          absWorkingDir: consumer,
          bundle: true,
          write: false,
          metafile: true,
          jsx: 'automatic',
          define: { 'process.env.NODE_ENV': '"production"' },
          stdin: {
            resolveDir: consumer,
            loader: 'tsx',
            contents: `
          import {createRoot} from 'react-dom/client'
          import {DependencySchedule} from './dependency-schedule.js'
          createRoot(document.getElementById('root')).render(<DependencySchedule />)
        `
          }
        })
        const inputs = Object.keys(bundle.metafile.inputs)
        for (const pkg of ['analytics', 'core', 'layouts'])
          assert.ok(
            inputs.some(
              (p) =>
                p.startsWith('node_modules/') &&
                p.includes('/@graphspotlight/' + pkg + '/dist/')
            ),
            pkg
          )
        const app = await context.newPage()
        await app.setContent('<main id="root"></main>')
        await app.addScriptTag({ content: bundle.outputFiles[0].text })
        const select = app.getByRole('combobox', { name: 'Review predecessor' })
        const apply = app.getByRole('button', { name: 'Apply dependency' })
        const desk = app.getByRole('region', { name: 'Desk' })
        const saved = app.getByRole('list', { name: 'Saved dependencies' })
        await expect(desk).toContainText('05-11 to 05-11')
        await select.selectOption('proof')
        await apply.click()
        await expect(desk).toContainText('05-14 to 05-14')
        await select.selectOption('handoff')
        await apply.click()
        await expect(app.getByRole('status')).toContainText('cycle')
        await expect(saved).toContainText('proof → review')
        await app.getByRole('button', { name: 'Reset schedule' }).click()
        await expect(select).toHaveValue('brief')
        await expect(desk).toContainText('05-11 to 05-11')
        process.stdout.write(
          JSON.stringify({
            files,
            installation,
            browser: browser.version(),
            result: 'passed'
          }) + '\n'
        )
      },
      {
        sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
        consumerDependencies: [
          '@graphspotlight/core',
          '@graphspotlight/analytics',
          '@graphspotlight/layouts',
          '@graphspotlight/engine',
          '@graphspotlight/renderer',
          'react',
          'react-dom',
          '@types/react',
          '@types/react-dom',
          'typescript'
        ]
      }
    )
  } finally {
    await browser.close()
  }
} finally {
  await site.close()
}
