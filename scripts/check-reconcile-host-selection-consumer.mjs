/* global window */
import assert from 'node:assert/strict'
import { copyFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const fixture = 'source-selection.ts'
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await Promise.all([
      copyFile(
        join(root, 'docs/recipes/reconcile-host-selection.ts'),
        join(consumer, 'recipe.ts')
      ),
      copyFile(
        join(root, 'scripts/consumer-fixtures', fixture),
        join(consumer, fixture)
      ),
      writeFile(
        join(consumer, 'index.html'),
        [
          '<!doctype html>',
          '<div id="graph" style="width:500px;height:320px"></div>',
          '<button id="inspect" type="button" disabled>Inspect edge</button>',
          '<script type="module" src="/source-selection.ts"></script>'
        ].join('\n')
      )
    ])
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--noEmit',
        '--module',
        'NodeNext',
        '--target',
        'ES2022',
        fixture
      ],
      consumer
    )
    const config = { root: consumer, configFile: false }
    await build(config)
    const server = await preview({
      ...config,
      preview: { host: '127.0.0.1', port: 0, strictPort: true }
    })
    try {
      const browser = await chromium.launch({
        executablePath: process.env.GRAPHORA_CHROMIUM_EXECUTABLE
      })
      try {
        const page = await browser.newPage()
        const pageErrors = []
        const secondaryErrors = []
        page.on('pageerror', (error) => pageErrors.push(error))
        page.on('console', (message) => {
          if (
            message.type() === 'error' &&
            message
              .text()
              .includes('Selection cleanup after source publication failed.')
          )
            secondaryErrors.push(message.text())
        })
        const origin = 'http://127.0.0.1:' + server.httpServer.address().port
        for (const mode of ['vanilla', 'uncontrolled', 'controlled']) {
          for (const throwFromHost of [false, true]) {
            const oldErrorCount = secondaryErrors.length
            await page.goto(origin + '/?mode=' + mode)
            await page.waitForFunction(() => window.sourceSelection)
            const point = await page.evaluate(() =>
              window.sourceSelection.edgePoint()
            )
            await page.locator('#graph canvas').click({ position: point })
            await page.evaluate(() => window.sourceSelection.focus())
            await page.evaluate(() => window.sourceSelection.filter(true))
            const hidden = await page.evaluate(() =>
              window.sourceSelection.read()
            )
            assert.equal(hidden.visibleEdges, 0)
            assert.deepEqual(hidden.selectedEdgeIds, ['edge'])
            assert.equal(hidden.focusedEdgeId, 'edge')
            assert.equal(hidden.events, 1)
            assert.equal(hidden.action, true)
            assert.equal(
              await page.evaluate(() => window.sourceSelection.reject()),
              true
            )
            await page.evaluate(() => window.sourceSelection.noChange())
            assert.deepEqual(
              await page.evaluate(() => window.sourceSelection.read()),
              hidden
            )
            await page.evaluate(() => window.sourceSelection.filter(false))
            const visible = await page.evaluate(() =>
              window.sourceSelection.read()
            )
            assert.equal(visible.visibleEdges, 1)
            assert.equal(visible.viewSourceVersion, visible.version)
            const { original, state } = await page.evaluate(
              (throwFromHost) =>
                window.sourceSelection.removeWithError(throwFromHost),
              throwFromHost
            )
            assert.equal(original, true)
            assert.equal(state.version, hidden.version + 1)
            assert.equal(state.sourceHasEdge, false)
            assert.equal(state.visibleEdges, 0)
            assert.equal(state.viewSourceVersion, state.version)
            assert.deepEqual(state.selectedEdgeIds, [])
            assert.equal(state.focusedEdgeId, null)
            assert.equal(state.events, 2)
            assert.equal(state.action, false)
            if (mode !== 'vanilla') assert.deepEqual(state.reactSelection, [])
            assert.deepEqual(state.viewport, hidden.viewport)
            assert.deepEqual(state.position, hidden.position)
            assert.equal(
              secondaryErrors.length - oldErrorCount,
              Number(throwFromHost)
            )
            process.stdout.write(
              JSON.stringify({
                mode,
                throwFromHost,
                finalSourceVersion: state.version,
                viewSourceVersion: state.viewSourceVersion,
                visibleEdges: state.visibleEdges
              }) + '\n'
            )
          }
        }
        assert.deepEqual(pageErrors, [])
      } finally {
        await browser.close()
      }
    } finally {
      await server.close()
    }
  },
  {
    packageManager: 'npm',
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/engine',
      '@graphspotlight/interactions',
      '@graphspotlight/react',
      '@graphspotlight/renderer',
      '@types/react',
      '@types/react-dom',
      'react',
      'react-dom',
      'typescript'
    ]
  }
)
