import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { URL } from 'node:url'

export async function buildOptionalSmoke({ consumer, served, scope, build }) {
  await mkdir(served, { recursive: true })
  await writeFile(
    path.join(consumer, 'elk.worker.mjs'),
    [
      "import ELK from 'elkjs/lib/elk.bundled.js'",
      "import { serveElkLayoutRequests } from '" + scope + "layout-elk'",
      'serveElkLayoutRequests(self, new ELK())'
    ].join('\n')
  )
  const entries = [
    "import { createGraphEngine } from '" + scope + "engine'",
    "import { createElkLayout, createElkWorkerEngine } from '" +
      scope +
      "layout-elk'",
    "import { createWebGLForceLayout } from '" + scope + "layout-webgl'",
    "import { WebGLGraphRenderer } from '" + scope + "renderer-webgl'",
    "import { parseGraphMl, serializeGraphMl } from '" +
      scope +
      "adapter-graphml'"
  ]
  await writeFile(
    path.join(consumer, 'optionals.mjs'),
    entries.join('\n') + '\n' + optionalEntry
  )
  const bundles = await build({
    absWorkingDir: consumer,
    entryPoints: ['optionals.mjs', 'elk.worker.mjs'],
    outdir: served,
    bundle: true,
    format: 'esm',
    metafile: true
  })
  const inputs = Object.keys(bundles.metafile.inputs)
  for (const folder of [
    'renderer-webgl',
    'layout-webgl',
    'layout-elk',
    'adapter-graphml'
  ]) {
    const prefix = '/' + scope + folder + '/'
    assert.ok(
      inputs.some(
        (file) => file.startsWith('node_modules/') && file.includes(prefix)
      ),
      folder
    )
  }
  assert.ok(
    inputs.some(
      (file) => file.startsWith('node_modules/') && file.includes('/elkjs/')
    )
  )
  assert.ok(
    inputs.some(
      (file) =>
        file.startsWith('node_modules/') &&
        file.includes('/@federicocarboni/saxe/')
    )
  )
  await writeFile(
    path.join(served, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Packaged optionals</title>' +
      '<main id="graph" style="width:480px;height:320px"></main>' +
      '<script type="module" src="./optionals.js"></script>\n'
  )
}

export async function runOptionalSmoke(browser, origin) {
  const page = await browser.newPage()
  const pageErrors = []
  const outside = []
  const workers = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('worker', (worker) => workers.push(new URL(worker.url()).pathname))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    outside.push(url.hostname)
    return route.abort()
  })
  try {
    await page.goto(origin + '/optional-runtime/index.html')
    const report = await page.evaluate(() => globalThis.optionalSmoke)
    assert.deepEqual(pageErrors, [])
    assert.deepEqual(outside, [])
    assert.deepEqual(workers, ['/optional-runtime/elk.worker.js'])
    assert.equal(report.webgl.layoutBackend, 'webgl')
    assert.match(report.webgl.renderer, /swiftshader/i)
    assert.equal(report.webgl.rendererBackend, 'webgl')
    assert.equal(report.webgl.layoutFallbackReason, 'graph-too-large')
    assert.equal(report.webgl.rendererFallbackReason, 'webgl-unavailable')
    assert.deepEqual(report.elk, { worker: true, nodes: 3, leftToRight: true })
    assert.deepEqual(report.graphml, { nodes: 2, edges: 1, roundTrip: true })
    return report
  } finally {
    await page.close()
  }
}

const optionalEntry = `
const host = document.querySelector("#graph")
const graph = {
  nodes: [
    { id: "a", position: { x: -60, y: -20 } },
    { id: "b", position: { x: 10, y: 30 } },
    { id: "c", position: { x: 60, y: -10 } }
  ],
  edges: [
    { id: "ab", source: "a", target: "b", directed: true },
    { id: "bc", source: "b", target: "c", directed: true }
  ]
}
function check(value, message) {
  if (!value) throw new Error(message)
}
function finitePositions(result) {
  check(result.positions.length === 3, "Expected three positioned nodes")
  check(result.positions.every(({ position: { x, y } }) => Number.isFinite(x) && Number.isFinite(y)), "Non-finite position")
}
async function testInstalledPackages() {
  const renderer = new WebGLGraphRenderer()
  const engine = createGraphEngine({ graph, renderer })
  const fallbackRenderer = new WebGLGraphRenderer({ disableWebGL: true })
  const fallbackEngine = createGraphEngine({ graph, renderer: fallbackRenderer })
  const worker = new Worker(new URL("./elk.worker.js", import.meta.url), { type: "module" })
  const elk = createElkWorkerEngine(worker)
  try {
    engine.mount(host)
    engine.render()
    const render = renderer.getFrameReport()
    check(render?.nodeInstances === 3 && render.edgeVertices > 0, "Missing WebGL graph geometry")
    const layout = createWebGLForceLayout({ iterations: 4, seed: 3, fallback: "error" })
    finitePositions(await layout.run(engine.snapshot()))
    const report = layout.getLastReport()
    const fallbackLayout = createWebGLForceLayout({ iterations: 4, seed: 3, maxNodes: 2 })
    finitePositions(await fallbackLayout.run(engine.snapshot()))
    const fallback = fallbackLayout.getLastReport()
    check(fallback?.backend === "cpu", "Expected CPU layout fallback")
    engine.destroy()
    fallbackEngine.mount(host)
    fallbackEngine.render()
    const canvas = fallbackRenderer.getFrameReport()
    check(canvas?.backend === "canvas", "Expected Canvas renderer fallback")
    const elkResult = await createElkLayout({ elk, direction: "LR" }).run(fallbackEngine.snapshot())
    finitePositions(elkResult)
    const [a, b, c] = elkResult.positions
    const xml = '<graphml xmlns="http://graphml.graphdrawing.org/xmlns"><graph edgedefault="directed"><node id="a"/><node id="b"/><edge id="ab" source="a" target="b"/></graph></graphml>'
    const parsed = parseGraphMl(xml)
    check(parsed.ok, "GraphML import failed")
    const serialized = serializeGraphMl(parsed.document)
    check(serialized.ok, "GraphML export failed")
    const reloaded = parseGraphMl(serialized.xml)
    check(reloaded.ok, "GraphML re-import failed")
    return {
      webgl: { layoutBackend: report.backend, renderer: report.renderer, rendererBackend: render.backend,
        layoutFallbackReason: fallback.fallbackReason, rendererFallbackReason: canvas.fallbackReason },
      elk: { worker: true, nodes: elkResult.positions.length, leftToRight: a.position.x < b.position.x && b.position.x < c.position.x },
      graphml: { nodes: reloaded.document.graph.nodes.length, edges: reloaded.document.graph.edges.length,
        roundTrip: JSON.stringify(reloaded.document) === JSON.stringify(parsed.document) }
    }
  } finally {
    elk.dispose()
    worker.terminate()
    fallbackEngine.destroy()
    engine.destroy()
  }
}
window.optionalSmoke = testInstalledPackages()
`
