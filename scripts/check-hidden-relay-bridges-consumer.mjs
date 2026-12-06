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
const site = await preview({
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
      viewport: { width: 320, height: 820 }
    })
    const page = await context.newPage()
    await page.goto(
      'http://127.0.0.1:' +
        site.httpServer.address().port +
        '/storybook/iframe.html?id=hidden-relay-bridges--trace-original-transfers'
    )
    await page.getByText('Copyable example', { exact: true }).click()
    await page.getByRole('button', { name: 'Copy code' }).click()
    await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
    const source = await page.evaluate(() => navigator.clipboard.readText())
    assert.equal(
      source,
      await readFile(
        path.join(root, 'apps/storybook/src/recipes/hidden-relay-bridges.tsx'),
        'utf8'
      )
    )
    await withPackedConsumer(
      root,
      async ({ consumer, run, installation }) => {
        await writeFile(path.join(consumer, 'hidden-relay-bridges.tsx'), source)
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
            'hidden-relay-bridges.tsx'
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
        import {RelayBridgeExplorer} from './hidden-relay-bridges.js'
        createRoot(document.querySelector('main')).render(<RelayBridgeExplorer />)
      `
          }
        })
        const inputs = Object.keys(bundle.metafile.inputs)
        for (const name of ['core', 'engine', 'renderer'])
          assert.ok(
            inputs.some(
              (input) =>
                input.startsWith('node_modules/') &&
                input.includes('/@graphspotlight/' + name + '/dist/')
            ),
            name
          )
        const app = await context.newPage()
        await app.setContent('<main></main>')
        await app.addScriptTag({ content: bundle.outputFiles[0].text })
        const originals = app.getByRole('list', {
          name: 'Original connections'
        })
        await expect(originals.getByRole('listitem')).toHaveCount(10)
        await app.getByRole('button', { name: 'Hide both relays' }).click()
        await expect(app.getByRole('status')).toContainText('Virtual links: 2')
        await app
          .getByText('Virtual link desk → print', { exact: true })
          .click()
        const steps = app.getByRole('list', {
          name: 'Original transfers to print'
        })
        await expect(steps.getByRole('listitem')).toHaveText([
          '10 · desk → 7',
          'west-print · 7 → print'
        ])
        await app.getByRole('button', { name: 'Reveal this path' }).click()
        await expect(steps).toContainText('east-print')
        await expect(originals).toContainText('west-print')
        await app.getByRole('button', { name: 'Show all originals' }).click()
        await expect(originals.getByRole('listitem')).toHaveCount(10)
        process.stdout.write(
          JSON.stringify({
            result: 'passed',
            installation,
            browser: browser.version()
          }) + '\n'
        )
      },
      {
        sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
        consumerDependencies: [
          '@graphspotlight/core',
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
