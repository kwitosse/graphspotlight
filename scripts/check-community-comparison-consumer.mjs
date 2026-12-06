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
const storyId = 'community-comparison--compare-boundaries'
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
    assert.equal(title, 'Compare community boundaries')
    await page.goto(base + '/storybook/iframe.html?id=' + storyId)
    await expect(
      page.getByRole('heading', { name: title, level: 1, exact: true })
    ).toBeVisible()
    await page.getByText('Copyable example', { exact: true }).click()
    await page.getByRole('button', { name: 'Copy code' }).click()
    await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
    const source = await page.evaluate(() => navigator.clipboard.readText())
    const filename = 'community-comparison.tsx'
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
      import { CommunityComparison } from './community-comparison.js'
      createRoot(document.querySelector('main')).render(<CommunityComparison />)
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
        const groups = app
          .getByRole('list', { name: 'Group memberships' })
          .getByRole('listitem')
        await expect(groups).toHaveText(['A1, A2, A3', 'B1, B2, B3'])
        await expect(
          app.getByRole('region', { name: 'Strong-link components' })
        ).toContainText('-0.029')
        await app.keyboard.press('Tab')
        await expect(
          app.getByRole('combobox', { name: 'Network', exact: true })
        ).toBeFocused()
        await app.keyboard.press('Tab')
        await expect(
          app.getByRole('combobox', {
            name: 'Minimum link weight',
            exact: true
          })
        ).toBeFocused()
        await app.keyboard.press('ArrowUp')
        await expect(groups).toHaveText(['A1, A2, A3, B1, B2, B3'])
        await app.keyboard.press('ArrowDown')
        await expect(groups).toHaveCount(2)
        await expect(
          app.getByRole('img').locator('canvas').first()
        ).toBeVisible()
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
