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
const storyId = 'min-cost-transport--plan-shipment'
const website = await preview({
  configFile: false,
  root,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0 }
})
try {
  const browser = await chromium.launch({
    executablePath: process.env.GRAPHORA_CHROMIUM
  })
  try {
    const context = await browser.newContext({
      permissions: ['clipboard-read', 'clipboard-write'],
      viewport: { width: 320, height: 900 }
    })
    const page = await context.newPage()
    const base = 'http://127.0.0.1:' + website.httpServer.address().port
    const coverage = await context.request.get(
      base + '/storybook/coverage.json'
    )
    assert.ok(coverage.ok())
    const title = (await coverage.json()).stories.find(
      (story) => story.id === storyId
    )?.title
    assert.equal(title, 'Plan the lowest-cost shipment')
    const index = await context.request.get(base + '/storybook/index.json')
    assert.ok(index.ok())
    assert.equal((await index.json()).entries[storyId].name, title)
    await page.goto(base + '/storybook/iframe.html?id=' + storyId)
    await expect(
      page.getByRole('heading', { name: title, level: 1, exact: true })
    ).toBeVisible()
    await page.getByText('Copyable example', { exact: true }).click()
    await page.getByRole('button', { name: 'Copy code' }).click()
    await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
    const source = await page.evaluate(() => navigator.clipboard.readText())
    const filename = 'min-cost-transport.tsx'
    assert.equal(
      source,
      await readFile(
        path.join(root, 'apps/storybook/src/recipes', filename),
        'utf8'
      )
    )
    const packages = ['analytics', 'core', 'engine', 'renderer'].map(
      (name) => '@graphspotlight/' + name
    )

    await withPackedConsumer(
      root,
      async ({ consumer, run, installation }) => {
        await writeFile(path.join(consumer, filename), source)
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
            filename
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
      import { createRoot } from 'react-dom/client'
      import { MinCostTransport } from './min-cost-transport.js'
      createRoot(document.querySelector('main')).render(<MinCostTransport />)
    `
          }
        })
        for (const name of packages) {
          assert.ok(
            Object.keys(bundle.metafile.inputs).some(
              (input) =>
                input.startsWith('node_modules/') &&
                input.includes('/' + name + '/dist/')
            ),
            name
          )
        }
        const app = await context.newPage()
        const errors = []
        app.on('pageerror', (error) => errors.push(error.message))
        await app.setContent('<!doctype html><main></main>')
        await app.addScriptTag({ content: bundle.outputFiles[0].text })
        await expect(
          app.getByRole('heading', { name: title, level: 1, exact: true })
        ).toBeVisible()
        const status = app.getByRole('status')
        const solve = app.getByRole('button', { name: 'Solve shipment' })
        const limit = app.getByRole('checkbox', {
          name: 'Try a 100-scan work limit'
        })
        const table = app.getByRole('table', {
          name: 'Lane costs and shipments'
        })
        await expect(status).toHaveText('Ready to compute a shipment plan.')
        await app.keyboard.press('Tab')
        await expect(
          app.getByRole('combobox', { name: 'Network', exact: true })
        ).toBeFocused()
        await app.keyboard.press('Tab')
        await expect(solve).toBeFocused()
        await app.keyboard.press('Space')
        await expect(status).toHaveText(
          'Optimal · 7 of 7 units shipped · Total transport cost €26.50.'
        )
        await expect(
          table.getByRole('row').filter({ hasText: 'North → Hub' })
        ).toContainText('3 (full)')
        await expect(
          app.getByRole('img').locator('canvas').first()
        ).toBeVisible()
        await app.keyboard.press('Tab')
        await expect(limit).toBeFocused()
        await app.keyboard.press('Space')
        await app.keyboard.press('Shift+Tab')
        await expect(solve).toBeFocused()
        await app.keyboard.press('Enter')
        await expect(status).toHaveText(
          'Work limit reached after 100 arc scans. Feasibility unresolved for this run.'
        )
        await expect(table.getByText('—', { exact: true })).toHaveCount(6)
        await expect(app.getByText(/Total transport cost/)).toHaveCount(0)
        assert.deepEqual(errors, [])
        process.stdout.write(
          JSON.stringify({
            result: 'passed',
            title,
            packages,
            installation,
            browser: browser.version()
          }) + '\n'
        )
      },
      {
        sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
        consumerDependencies: [
          ...packages,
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
  await website.close()
}
