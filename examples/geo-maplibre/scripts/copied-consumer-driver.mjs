/* global document */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'
import { chromium } from 'playwright'

const output = path.resolve(process.argv[2]),
  resolutions = {},
  files = {},
  cases = []
for (const name of [
  '@graphspotlight/core',
  '@graphspotlight/engine',
  '@graphspotlight/adapter-csv',
  '@graphspotlight/adapter-maplibre/maplibre',
  '@graphspotlight/react',
  'maplibre-gl',
  'react',
  'react-dom/client'
]) {
  const resolved = realpathSync(fileURLToPath(import.meta.resolve(name)))
  assert.ok(resolved.startsWith(process.cwd() + '/node_modules/'), resolved)
  assert.ok(!resolved.includes('/packages/'), resolved)
  resolutions[name] = resolved
}
const peer = JSON.parse(
  await readFile('node_modules/maplibre-gl/package.json', 'utf8')
)
assert.equal(peer.version, '6.19.0')
assert.equal(
  JSON.parse(await readFile('node_modules/react/package.json', 'utf8')).version,
  '18.3.1'
)
const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader']
})
try {
  for (const framework of ['vanilla', 'react']) {
    const extension = framework === 'react' ? 'tsx' : 'ts'
    for (const name of ['index.html', `main.${extension}`]) {
      const from = path.join('copied-recipes', framework, name),
        bytes = await readFile(from)
      await cp(from, name)
      files[`${framework}/${name}`] = {
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex')
      }
    }
    const readinessName = 'map-source-readiness.ts'
    const readinessCopy = path.join('copied-recipes', readinessName)
    const readinessBytes = await readFile(readinessCopy)
    await cp(readinessCopy, readinessName)
    files[readinessName] = {
      bytes: readinessBytes.length,
      sha256: createHash('sha256').update(readinessBytes).digest('hex')
    }
    await cp('copied-recipes/vite.config.ts', 'vite.config.ts')
    await mkdir('public', { recursive: true })
    await cp(path.join('owned-inputs', framework), 'public', {
      recursive: true
    })
    await cp(
      'copied-recipes/THIRD_PARTY_NOTICES.txt',
      'public/THIRD_PARTY_NOTICES.txt'
    )
    await cp(
      'copied-recipes/GRAPHORA-LICENSE.txt',
      'public/GRAPHORA-LICENSE.txt'
    )
    execFileSync(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--target',
        'ES2022',
        '--jsx',
        'react-jsx',
        '--types',
        'vite/client',
        `main.${extension}`
      ],
      {
        stdio: 'pipe',
        env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' }
      }
    )
    // Uses the exact displayed config without aliases to any repository files.
    await build()
    const assets = await readdir('dist/assets')
    assert.ok(
      assets.some((name) => name.endsWith('.mjs')),
      'real emitted ESM MapLibre worker'
    )
    assert.ok(
      assets.some((name) => name.endsWith('.css')),
      'real emitted CSS'
    )
    const base = '/consumer/'
    const server = createServer(async (request, response) => {
      try {
        const url = new URL(request.url, 'http://127.0.0.1')
        assert.ok(url.pathname.startsWith(base))
        let relative = decodeURIComponent(url.pathname.slice(base.length))
        if (!relative || relative.endsWith('/')) relative += 'index.html'
        const filename = path.resolve('dist', relative)
        assert.ok(filename.startsWith(path.resolve('dist') + path.sep))
        const body = await readFile(filename)
        response.writeHead(200, {
          'Content-Type':
            {
              '.html': 'text/html',
              '.js': 'text/javascript',
              '.mjs': 'text/javascript',
              '.css': 'text/css',
              '.png': 'image/png',
              '.json': 'application/json',
              '.csv': 'text/csv',
              '.txt': 'text/plain'
            }[path.extname(filename)] ?? 'application/octet-stream'
        })
        response.end(body)
      } catch {
        response.writeHead(404)
        response.end('Not found')
      }
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    try {
      const origin = `http://127.0.0.1:${server.address().port}`
      const page = await browser.newPage({
          viewport: { width: 1000, height: 700 }
        }),
        errors = [],
        requests = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('request', (request) => requests.push(request.url()))
      await page.goto(origin + base)
      await page.waitForFunction(
        () =>
          document.querySelector('#status')?.textContent ===
          'ready: 2 usable source locations'
      )
      const pixels = await page
        .locator('canvas[data-graphora-renderer="canvas-2d"]')
        .evaluate((canvas) => {
          const context = canvas.getContext('2d'),
            data = context.getImageData(0, 0, canvas.width, canvas.height).data
          for (let index = 0; index < data.length; index += 4)
            if (data[index + 3] !== 0) return true
          return false
        })
      assert.equal(pixels, true, 'actual geographic overlay painted')
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export map image (PNG)' }).click()
      const png = await download
      assert.equal(png.suggestedFilename(), 'graphora-map.png')
      assert.equal(
        (await readFile(await png.path())).subarray(1, 4).toString(),
        'PNG'
      )
      assert.deepEqual(errors, [])
      assert.ok(
        requests.every(
          (url) =>
            url.startsWith(origin) ||
            url.startsWith('blob:') ||
            url.startsWith('data:')
        )
      )
      await page.screenshot({
        path: path.join(output, `installed-${framework}.png`)
      })
      cases.push({
        framework,
        origin,
        base,
        painted: pixels,
        png: true,
        errors,
        requests
      })
      await page.close()
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  }
  await writeFile(
    path.join(output, 'report.json'),
    JSON.stringify({ peer: peer.version, resolutions, files, cases }, null, 2) +
      '\n'
  )
} finally {
  await browser.close()
}
