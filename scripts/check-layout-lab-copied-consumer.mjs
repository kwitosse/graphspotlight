/* global navigator, document */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(process.argv[2] ?? '/tmp/graphora-lab-copied')
const browser = await chromium.launch()
const digest = (text) => createHash('sha256').update(text).digest('hex')

async function withSite(directory, operate) {
  const server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, 'http://127.0.0.1').pathname
      const filename = path.resolve(
        directory,
        '.' + (pathname === '/' ? '/index.html' : pathname)
      )
      assert.ok(filename.startsWith(directory + path.sep))
      const contentType = {
        '.js': 'text/javascript',
        '.html': 'text/html',
        '.css': 'text/css'
      }[path.extname(filename)]
      if (contentType) response.setHeader('Content-Type', contentType)
      response.end(await readFile(filename))
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    return await operate(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

try {
  const copied = await withSite(
    path.join(root, 'dist/examples/vanilla/layout-lab'),
    async (origin) => {
      const context = await browser.newContext({
        permissions: ['clipboard-read', 'clipboard-write']
      })
      try {
        const page = await context.newPage()
        await page.goto(origin)
        await page.getByLabel('Hold anchor in place').check()
        await page.getByLabel('Enlarge Cache card').check()
        await page.getByLabel('Link distance').selectOption('185')
        await page.getByLabel('Direction for existing nodes').selectOption('x')
        await page.getByLabel('Preview mode').selectOption('new')
        await page.getByRole('button', { name: 'Load neighbors' }).click()
        await page.getByRole('button', { name: 'Compare and preview' }).click()
        await page.waitForFunction(() =>
          document
            .querySelector('#status')
            ?.textContent?.startsWith('Previewing')
        )
        const original = await page
          .locator('#graph')
          .getAttribute('data-layout-state')
        const sample = JSON.parse(original).shown
        assert.equal(sample.length, 3)
        await page.getByText('Source and reproducible recipe').click()
        const sources = {}
        for (const framework of ['vanilla', 'react']) {
          await page.getByLabel('Framework').selectOption(framework)
          await page.getByRole('button', { name: 'Copy recipe' }).click()
          await page.getByText('Recipe copied.', { exact: true }).waitFor()
          sources[framework] = await page.evaluate(() =>
            navigator.clipboard.readText()
          )
          assert.equal(
            sources[framework],
            await page.locator('#source-content').textContent()
          )
        }
        assert.equal(
          await page.locator('#graph').getAttribute('data-layout-state'),
          original
        )
        return { sources, sample }
      } finally {
        await context.close()
      }
    }
  )

  await mkdir(output, { recursive: true })
  await withPackedConsumer(
    root,
    async ({ consumer, run, installation }) => {
      const cases = []
      for (const [framework, source] of Object.entries(copied.sources)) {
        const sample = path.join(consumer, framework)
        const entry = 'main.ts'
        await mkdir(sample)
        await writeFile(path.join(sample, entry), source)
        await writeFile(
          path.join(sample, 'index.html'),
          '<!doctype html><div id="graph" style="height: 500px"></div><script type="module" src="/main.ts"></script>'
        )
        run(
          process.execPath,
          [
            'node_modules/typescript/bin/tsc',
            '--strict',
            '--noEmit',
            '--target',
            'ES2022',
            '--module',
            'ESNext',
            '--moduleResolution',
            'Bundler',
            `${framework}/${entry}`
          ],
          consumer
        )
        const dist = path.join(consumer, `dist-${framework}`)
        await build({
          configFile: false,
          root: sample,
          base: './',
          build: { outDir: dist, emptyOutDir: true }
        })
        await withSite(dist, async (origin) => {
          const page = await browser.newPage()
          const errors = []
          page.on('pageerror', (error) => errors.push(error.message))
          try {
            await page.goto(origin)
            await page
              .getByRole('button', { name: 'Preview', exact: true })
              .click()
            await page.getByText('Preview ready', { exact: true }).waitFor()
            const positions = JSON.parse(
              await page.getByRole('status').getAttribute('data-positions')
            )
            assert.deepEqual(positions, copied.sample)
            await page
              .getByRole('button', { name: 'Apply', exact: true })
              .click()
            await page.getByText('Applied', { exact: true }).waitFor()
            await page.locator('canvas').first().waitFor()
            assert.deepEqual(errors, [])
            cases.push({ framework, sha256: digest(source), positions })
          } finally {
            await page.close()
          }
        })
      }
      await writeFile(
        path.join(output, 'report.json'),
        JSON.stringify(
          {
            revision: run('git', ['rev-parse', 'HEAD']).trim(),
            sourceDirty: run('git', ['status', '--porcelain']).trim() !== '',
            installation,
            cases
          },
          null,
          2
        ) + '\n'
      )
      process.stdout.write(
        `Verified ${cases.length} copied and installed recipes.\n`
      )
    },
    {
      consumerDependencies: [
        '@graphora/core',
        '@graphora/engine',
        '@graphora/renderer',
        '@graphora/layouts',
        '@graphora/react',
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
