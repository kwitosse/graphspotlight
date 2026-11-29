/* global navigator, document */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(
  process.argv[2] ?? `/tmp/graphora-lab-copied-${Date.now()}`
)
let browser
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const report = {
  revision: git('rev-parse', 'HEAD'),
  sourceDirty: git('status', '--porcelain') !== '',
  sourceStatus: git('status', '--porcelain'),
  startedAt: new Date().toISOString(),
  status: 'running',
  cases: []
}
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

async function hashes(directory) {
  const files = []
  async function visit(relative = '') {
    for (const entry of (
      await readdir(path.join(directory, relative), { withFileTypes: true })
    ).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = path.join(relative, entry.name)
      if (entry.isDirectory()) await visit(name)
      else if (entry.isFile()) {
        const bytes = await readFile(path.join(directory, name))
        files.push({ path: name, bytes: bytes.length, sha256: digest(bytes) })
      }
    }
  }
  await visit()
  return files
}

await mkdir(output, { recursive: true })
assert.deepEqual(
  await readdir(output),
  [],
  'Use a fresh evidence directory for each attempt.'
)

try {
  await writeFile(
    path.join(output, 'source.patch'),
    git('diff', '--binary', 'HEAD') + '\n'
  )
  browser = await chromium.launch()
  await withPackedConsumer(
    root,
    async ({
      consumer,
      run,
      installation,
      artifacts,
      externalSources,
      versionChecks,
      externalPacking
    }) => {
      Object.assign(report, {
        installation,
        artifacts,
        externalSources,
        versionChecks,
        externalPacking
      })
      report.sourceFiles = await hashes(
        path.join(root, 'examples/vanilla/layout-lab/src')
      )
      run('pnpm', ['examples:build:layout-lab'])
      report.sourceBundle = await hashes(
        path.join(root, 'dist/examples/vanilla/layout-lab')
      )
      const copied = await withSite(
        path.join(root, 'dist/examples/vanilla/layout-lab'),
        async (origin) => {
          const context = await browser.newContext({
            permissions: ['clipboard-read', 'clipboard-write']
          })
          try {
            const page = await context.newPage()
            await page.goto(origin)
            await page.locator('#lab-theme').selectOption('dark')
            await page.getByLabel('Hold anchor in place').check()
            await page.getByLabel('Enlarge Cache card').check()
            await page.getByLabel('Link distance').selectOption('185')
            await page
              .getByLabel('Direction for existing nodes')
              .selectOption('x')
            await page.getByLabel('Preview mode').selectOption('new')
            await page.getByRole('button', { name: 'Load neighbors' }).click()
            await page
              .getByRole('button', { name: 'Compare and preview' })
              .click()
            await page.waitForFunction(() =>
              document
                .querySelector('#status')
                ?.textContent?.startsWith('Previewing')
            )
            assert.equal(
              await page.locator('html').getAttribute('data-theme'),
              'dark'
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
            report.configuration = {
              dark: true,
              pins: ['gateway'],
              grow: true,
              spacing: 185,
              axes: 'x',
              mode: 'new'
            }
            report.sourcePreview = JSON.parse(original)
            return { sources, sample }
          } finally {
            await context.close()
          }
        }
      )

      // Keep the exact clipboard bytes even if compilation or execution fails.
      for (const [framework, source] of Object.entries(copied.sources)) {
        await mkdir(path.join(output, framework), { recursive: true })
        await writeFile(path.join(output, framework, 'main.ts'), source)
      }
      await cp(
        path.join(consumer, 'package.json'),
        path.join(output, 'consumer-package.json')
      )
      await cp(
        path.join(consumer, 'pnpm-lock.yaml'),
        path.join(output, 'consumer-pnpm-lock.yaml')
      )
      await cp(
        path.join(consumer, 'pnpm-workspace.yaml'),
        path.join(output, 'consumer-pnpm-workspace.yaml')
      )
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
        await cp(dist, path.join(output, framework, 'dist'), {
          recursive: true
        })
        const bundle = await hashes(dist)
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
            report.cases.push({
              framework,
              recipe: `${framework}/main.ts`,
              sha256: digest(source),
              positions,
              bundle
            })
          } finally {
            await page.close()
          }
        })
      }
      report.status = 'passed'
      process.stdout.write(
        `Verified ${report.cases.length} copied and installed recipes.\n`
      )
    },
    {
      captureArtifactFiles: true,
      consumerDependencies: [
        '@graphspotlight/core',
        '@graphspotlight/engine',
        '@graphspotlight/renderer',
        '@graphspotlight/layouts',
        '@graphspotlight/react',
        'react',
        'react-dom',
        '@types/react',
        '@types/react-dom',
        'typescript'
      ]
    }
  )
} catch (error) {
  report.status = 'failed'
  report.error = error instanceof Error ? error.stack : String(error)
  await writeFile(
    path.join(output, 'failure.log'),
    [report.error, error.stdout, error.stderr].filter(Boolean).join('\n')
  )
  throw error
} finally {
  report.completedAt = new Date().toISOString()
  report.revisionAfter = git('rev-parse', 'HEAD')
  report.sourceDirtyAfter = git('status', '--porcelain') !== ''
  await writeFile(
    path.join(output, 'report.json'),
    JSON.stringify(report, null, 2) + '\n'
  )
  await browser?.close()
}
