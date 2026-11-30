/* global AbortController, Image, document, DOMParser, btoa, fetch, WebSocket, setTimeout, clearTimeout */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { chromium } from 'playwright'
import { runGraphExportJob } from '@graphspotlight/export-browser'

const entry = import.meta.resolve('@graphspotlight/export-browser')
assert.ok(
  realpathSync(fileURLToPath(entry)).startsWith(
    `${process.cwd()}/node_modules/`
  )
)
const graphJson = JSON.stringify({
  nodes: [
    { id: 'a', label: 'Alpha  <&>', position: { x: -100, y: 0 } },
    { id: 'b', label: 'Beta', position: { x: 100, y: 0 } },
    { id: 'c', label: 'Literal <script>', position: { x: 0, y: 120 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', label: 'dependency', directed: true },
    { id: 'bc', source: 'b', target: 'c' }
  ]
})
await writeFile('graph.json', graphJson)
const importCode = `import { registerHooks } from 'node:module'; registerHooks({ resolve(name, context, next) { if (name === 'playwright') throw new Error('Browser peer resolved during import'); return next(name, context); } }); for (const name of ['document', 'Image', 'Worker']) Object.defineProperty(globalThis, name, { get() { throw new Error('DOM read during import'); } }); globalThis.setTimeout = () => { throw new Error('Timer created during import'); }; const before = process.listenerCount('SIGINT'); const api = await import('@graphspotlight/export-browser'); if (typeof api.runGraphExportJob !== 'function' || process.listenerCount('SIGINT') !== before) throw new Error('Import side effect');`
execFileSync(process.execPath, ['--input-type=module', '-e', importCode], {
  cwd: process.cwd(),
  env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
  stdio: ['ignore', 'pipe', 'pipe']
})

const originalLaunch = chromium.launchServer
const servers = []
chromium.launchServer = async function (...args) {
  const server = await originalLaunch.apply(this, args)
  servers.push(server)
  return server
}
// Keep the backing-dimension check fractional even when the fitted CSS bounds
// change with the default graph marks.
const pixelRatio = 1.234
let result,
  abortChecked = false,
  unavailableChecked = false,
  busyChecked = false
try {
  let busy
  result = await runGraphExportJob(
    { graphJson, pixelRatio },
    {
      timeoutMs: 30000,
      onPhase(phase) {
        if (phase === 'launching')
          busy = runGraphExportJob({ graphJson }).then(
            () => {
              throw new Error('Concurrent job unexpectedly ran')
            },
            (error) => {
              assert.equal(error.code, 'BUSY')
              busyChecked = true
            }
          )
      }
    }
  )
  await busy
  const abort = new AbortController()
  await assert.rejects(
    runGraphExportJob(
      { graphJson },
      {
        signal: abort.signal,
        timeoutMs: 30000,
        onPhase(phase) {
          if (phase === 'rendering')
            abort.abort(new Error('controlled cancellation'))
        }
      }
    ),
    (error) => error.code === 'ABORTED'
  )
  abortChecked = true
  await assert.rejects(
    runGraphExportJob(
      { graphJson },
      {
        executablePath: path.join(process.cwd(), 'no-such-chromium'),
        timeoutMs: 30000
      }
    )
  )
  unavailableChecked = true
} finally {
  chromium.launchServer = originalLaunch
}
assert.equal(busyChecked, true)
assert.ok(servers.length >= 2)
assert.ok(
  servers.every(
    (server) =>
      server.process().exitCode !== null || server.process().signalCode !== null
  ),
  'An owned API browser survived job settlement'
)

const files = new Map(result.artifacts.map((item) => [item.format, item]))
const png = files.get('png'),
  svg = files.get('svg'),
  pdf = files.get('pdf')
assert.ok(png && svg && pdf)
assert.equal(Buffer.from(png.bytes).subarray(1, 4).toString(), 'PNG')
const svgText = Buffer.from(svg.bytes).toString('utf8')
assert.ok(svgText.includes('&lt;script&gt;'))
assert.ok(!svgText.includes('<script>'))
assert.equal(
  createHash('sha256').update(svgText).digest('hex'),
  result.manifest.pdf.sourceSvgSha256
)
const pdfDocument = await PDFDocument.load(pdf.bytes)
assert.equal(pdfDocument.getPageCount(), 1)
const mediaBox = pdfDocument.getPage(0).getSize()
assert.ok(Math.abs(mediaBox.width - (210 / 25.4) * 72) < 1)
assert.ok(Math.abs(mediaBox.height - (297 / 25.4) * 72) < 1)
assert.equal(result.manifest.networkRequests, 0)

const cli = path.join(process.cwd(), 'node_modules/.bin/graphora-export')
execFileSync(
  cli,
  [
    'graph.json',
    '--out-dir',
    'cli-result',
    '--paper',
    'letter',
    '--timeout-ms',
    '30000'
  ],
  {
    cwd: process.cwd(),
    env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  }
)
const cliPdf = await PDFDocument.load(await readFile('cli-result/graph.pdf'))
assert.equal(cliPdf.getPageCount(), 1)
const cliMediaBox = cliPdf.getPage(0).getSize()
assert.ok(Math.abs(cliMediaBox.width - (215.9 / 25.4) * 72) < 1)
assert.ok(Math.abs(cliMediaBox.height - (279.4 / 25.4) * 72) < 1)
const cliSvg = await readFile('cli-result/graph.svg', 'utf8')
assert.equal(cliSvg, svgText, 'CLI and API must share the same exported scene')

// Independent image reopen/geometry and positive controls for the exact network guard.
const { installExportNetworkGuard } = await import(
  new URL('./job-runtime.js', entry)
)
const verificationServer = await chromium.launchServer({
  host: '127.0.0.1',
  port: 0,
  headless: true,
  timeout: 30000
})
let verificationBrowser,
  context,
  pixels,
  geometry,
  blocked = 0
try {
  verificationBrowser = await chromium.connect(
    verificationServer.wsEndpoint(),
    { timeout: 30000 }
  )
  context = await verificationBrowser.newContext({ serviceWorkers: 'block' })
  await installExportNetworkGuard(context, () => blocked++)
  const page = await context.newPage()
  pixels = await page.evaluate(async (encoded) => {
    const image = new Image()
    image.src = `data:image/png;base64,${encoded}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const data = ctx.getImageData(0, 0, image.width, image.height).data
    let teal = 0
    for (let i = 0; i < data.length; i += 4)
      if (
        data[i] === 15 &&
        data[i + 1] === 118 &&
        data[i + 2] === 110 &&
        data[i + 3] === 255
      )
        teal++
    const corner = ctx.getImageData(image.width - 1, image.height - 1, 1, 1)
    return {
      width: image.width,
      height: image.height,
      teal,
      bottomRight: [...corner.data]
    }
  }, Buffer.from(png.bytes).toString('base64'))
  assert.equal(pixels.width, result.manifest.png.width)
  assert.equal(pixels.height, result.manifest.png.height)
  assert.ok(pixels.teal > 50, 'Actual PNG must contain rendered node pixels')
  const svgSize = result.manifest.svg
  assert.ok(
    [svgSize.width, svgSize.height].some(
      (size) => !Number.isInteger(size * pixelRatio)
    ),
    'The fixture must produce at least one fractional backing dimension'
  )
  assert.deepEqual(pixels.bottomRight, [255, 255, 255, 255])
  geometry = await page.evaluate(async (markup) => {
    const xml = new DOMParser().parseFromString(markup, 'image/svg+xml')
    if (xml.querySelector('parsererror,script,image,foreignObject'))
      throw new Error('Invalid or unsafe reopened SVG')
    const root = document.importNode(xml.documentElement, true)
    document.body.append(root)
    const positions = [...root.querySelectorAll('path[fill="#0f766e"]')].map(
      (node) => {
        const bounds = node.getBBox()
        const point = root.createSVGPoint()
        point.x = bounds.x + bounds.width / 2
        point.y = bounds.y + bounds.height / 2
        const center = point.matrixTransform(node.getCTM())
        return [center.x, center.y]
      }
    )
    const label = [...root.querySelectorAll('tspan')].find(
      (line) => line.textContent === 'Alpha  <&>'
    )
    const labelCharacters = label?.getNumberOfChars()
    root.remove()
    const image = new Image()
    image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(markup)))}`
    await image.decode()
    return {
      positions,
      labelCharacters,
      viewBox: xml.documentElement.getAttribute('viewBox'),
      width: image.width,
      height: image.height
    }
  }, svgText)
  assert.equal(geometry.labelCharacters, 'Alpha  <&>'.length)
  assert.equal(geometry.positions.length, 3)
  const [a, b, c] = geometry.positions
  assert.ok(a && b && c)
  assert.ok(Math.abs(a[1] - b[1]) < 0.001)
  assert.ok(Math.abs(c[0] - (a[0] + b[0]) / 2) < 0.001)
  assert.ok(Math.abs((b[0] - a[0]) / 200 - (c[1] - a[1]) / 120) < 0.001)
  assert.equal(blocked, 0)
  assert.equal(
    await page.evaluate(async () => {
      try {
        await fetch('https://example.invalid/blocked-export-control')
        return false
      } catch {
        return true
      }
    }),
    true
  )
  assert.equal(blocked, 1)
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const socket = new WebSocket(
          'wss://example.invalid/blocked-export-control'
        )
        const timer = setTimeout(() => resolve(false), 3000)
        socket.onclose = () => {
          clearTimeout(timer)
          resolve(true)
        }
        socket.onerror = () => {
          clearTimeout(timer)
          resolve(true)
        }
      })
  )
  assert.equal(blocked, 2)
} finally {
  await context?.close()
  await verificationBrowser?.close()
  await verificationServer.close()
}
assert.ok(
  verificationServer.process().exitCode !== null ||
    verificationServer.process().signalCode !== null
)
for (const item of result.artifacts)
  await writeFile(`api-graph.${item.format}`, item.bytes)
const report = {
  schemaVersion: 1,
  installedEntry: entry,
  browserVersion: result.manifest.browserVersion,
  importWithoutPeerResolution: true,
  realApiFormats: result.manifest.files,
  pdf: { pages: pdfDocument.getPageCount(), mediaBox },
  cliPdf: { pages: cliPdf.getPageCount(), mediaBox: cliMediaBox },
  sameSvgScene: true,
  pngPixels: pixels,
  svgGeometry: geometry,
  blockedRequestControls: blocked,
  busyChecked,
  abortChecked,
  unavailableChecked,
  ownedApiBrowsersExited: servers.length,
  verificationBrowserExited: true,
  manifest: result.manifest
}
process.stdout.write(`${JSON.stringify(report)}\n`)
