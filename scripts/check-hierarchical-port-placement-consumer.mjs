import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const recipe = 'hierarchical-port-placement.ts'
const worker = 'elk-arrangement-worker.ts'

const report = await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    for (const file of [recipe, worker]) {
      await copyFile(
        path.join(root, 'apps/storybook/src/recipes', file),
        path.join(consumer, file)
      )
    }
    const tsc = [
      'node_modules/typescript/bin/tsc',
      '--strict',
      '--noEmit',
      '--target',
      'ES2022',
      '--module',
      'NodeNext'
    ]
    run(process.execPath, [...tsc, recipe], consumer)
    // elkjs 0.12.1's own declaration file fails strict checking (TS2536).
    run(process.execPath, [...tsc, '--skipLibCheck', worker], consumer)
    const bundleOptions = {
      absWorkingDir: consumer,
      bundle: true,
      format: 'iife',
      write: false,
      metafile: true,
      platform: 'browser'
    }
    const [app, workerBundle] = await Promise.all([
      build({
        ...bundleOptions,
        stdin: {
          resolveDir: consumer,
          sourcefile: 'host.js',
          contents: `
            import { createElkWorkerEngine } from '@graphspotlight/layout-elk'
            import { qualifyHierarchicalPortPlacement, stockPortSupport } from './${recipe}'
            globalThis.qualify = async () => {
              const worker = new Worker(new URL('./assets/elk.js', location.href), { type: 'module' })
              const engine = createElkWorkerEngine(worker)
              worker.addEventListener('error', () => engine.dispose(), { once: true })
              let messages = 0
              const elk = { layout(graph) { messages++; return engine.layout(graph) } }
              async function verify(direction, mode) {
                const before = messages
                const result = await qualifyHierarchicalPortPlacement(elk, direction, mode)
                return { ...result, requests: messages - before }
              }
              try {
                const results = []
                for (const direction of ['LR', 'TB']) {
                  for (const mode of ['fixed', 'swapped', 'alternative', 'blocked', 'fixed']) {
                    results.push(await verify(direction, mode))
                  }
                }
                return { results, stockPortSupport }
              } finally {
                engine.dispose()
                worker.terminate()
              }
            }
          `
        }
      }),
      build({ ...bundleOptions, entryPoints: [worker] })
    ])
    assert.ok(
      Object.keys(app.metafile.inputs).every(
        (file) =>
          file === 'host.js' ||
          file === recipe ||
          file.startsWith('node_modules/')
      )
    )
    assert.ok(
      Object.keys(workerBundle.metafile.inputs).every(
        (file) => file === worker || file.startsWith('node_modules/')
      )
    )
    assert.ok(
      Object.keys(workerBundle.metafile.inputs).some((file) =>
        /(?:^|\/)node_modules\/elkjs\/lib\/elk\.bundled\.js$/.test(file)
      )
    )

    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      const requests = []
      const errors = []
      const origin = 'http://127.0.0.1:43119'
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        requests.push(url.href)
        if (url.origin !== origin) return route.abort()
        if (url.pathname === '/fixture/')
          return route.fulfill({
            contentType: 'text/html',
            body: '<h1>Installed port placement</h1><script src="./assets/app.js"></script>'
          })
        const asset = {
          '/fixture/assets/app.js': app,
          '/fixture/assets/elk.js': workerBundle
        }[url.pathname]
        return asset
          ? route.fulfill({
              contentType: 'text/javascript',
              body: asset.outputFiles[0].text
            })
          : route.abort()
      })
      await page.goto(origin + '/fixture/')
      const { results, stockPortSupport } = await page.evaluate(async () => {
        const { qualify, setTimeout, clearTimeout } = globalThis
        let timeout
        try {
          return await Promise.race([
            qualify(),
            new Promise((_, reject) => {
              timeout = setTimeout(
                () => reject(new Error('ELK worker timed out.')),
                15000
              )
            })
          ])
        } finally {
          clearTimeout(timeout)
        }
      })
      assert.equal(stockPortSupport.issues[0].code, 'ports')
      assert.equal(results.length, 10)
      const directions = []
      for (const direction of ['LR', 'TB']) {
        const [fixed, swapped, alternative, blocked, repeated] = results.filter(
          (result) => result.direction === direction
        )
        assert.deepEqual(fixed, repeated)
        assert.deepEqual(fixed.control, swapped.control)
        const axis = direction === 'LR' ? 'y' : 'x'
        const rankOffset = ({ boxes }) =>
          boxes.find(({ id }) => id === 'review')[axis] -
          boxes.find(({ id }) => id === 'archive')[axis]
        assert.ok(rankOffset(fixed.placed) < 0)
        assert.ok(rankOffset(swapped.placed) > 0)
        for (const result of [fixed, swapped, alternative]) {
          assert.equal(result.requests, 2)
          for (const edge of result.placed.paths) {
            assert.equal(edge.from.id, edge.id + ':out')
            assert.equal(edge.to.id, edge.id + ':in')
            assert.deepEqual(
              [edge.points[0].x, edge.points[0].y],
              [edge.from.x, edge.from.y]
            )
            assert.deepEqual(
              [edge.points.at(-1).x, edge.points.at(-1).y],
              [edge.to.x, edge.to.y]
            )
          }
        }
        const side = alternative.placed.paths.find(({ id }) => id === 'copy')
          .from.side
        assert.equal(side, direction === 'LR' ? 'NORTH' : 'WEST')
        assert.equal(alternative.profile, 'outer-side')
        assert.deepEqual(alternative.rejected, blocked.rejected)
        assert.equal(blocked.status, 'unsupported')
        assert.equal(blocked.requests, 0)
        directions.push({
          direction,
          nodeEndpoints: rankOffset(fixed.control),
          fixed: rankOffset(fixed.placed),
          swapped: rankOffset(swapped.placed),
          alternativeSide: side,
          blockedRequests: blocked.requests
        })
      }
      assert.deepEqual(errors, [])
      assert.deepEqual(
        requests,
        ['/fixture/', '/fixture/assets/app.js', '/fixture/assets/elk.js'].map(
          (url) => origin + url
        )
      )
      return {
        chromium: browser.version(),
        directions,
        artifacts: artifacts.filter(({ name }) =>
          [
            '@graphspotlight/core',
            '@graphspotlight/layout-elk',
            'elkjs'
          ].includes(name)
        ),
        workerAsset: '/fixture/assets/elk.js'
      }
    } finally {
      await browser.close()
    }
  },
  {
    extraDependencies: [{ name: 'elkjs', from: root }],
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/layout-elk',
      'elkjs',
      'typescript'
    ],
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS
  }
)
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
