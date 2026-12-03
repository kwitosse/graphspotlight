import { log } from 'node:console'
import assert from 'node:assert/strict'
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { withPackedConsumer } from './packed-consumer.mjs'
import { catalog, inventory, readJson, root } from './storybook-inventory.mjs'
import { publicTypeValues } from './storybook-type-values.mjs'

const recipes = path.join(root, 'apps/storybook/src/recipes')
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await cp(recipes, path.join(consumer, 'recipes'), { recursive: true })
    await cp(
      path.join(root, 'examples/vanilla/subtree-packing/src/recipe.ts'),
      path.join(consumer, 'recipes/subtree-packing.ts')
    )
    const files = (await readdir(path.join(consumer, 'recipes'))).filter(
      (file) => /\.tsx?$/.test(file)
    )
    assert.ok(files.length)
    const types = publicTypeValues(
      inventory(),
      readJson(path.join(catalog, 'coverage/type-values.json'))
    )
    await writeFile(
      path.join(consumer, 'recipes/public-type-values.ts'),
      types.source
    )
    const compilerArgs = [
      'node_modules/typescript/bin/tsc',
      '--strict',
      '--skipLibCheck',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      '--lib',
      'ES2022,DOM',
      '--jsx',
      'react-jsx'
    ]
    const exactOptionalRecipe = 'analysis-freshness.ts'
    run(
      process.execPath,
      [
        ...compilerArgs,
        '--exactOptionalPropertyTypes',
        '--noEmit',
        'recipes/' + exactOptionalRecipe
      ],
      consumer
    )
    run(
      process.execPath,
      [
        ...compilerArgs,
        '--outDir',
        'compiled',
        ...files.map((file) => 'recipes/' + file),
        'recipes/public-type-values.ts'
      ],
      consumer
    )
    const probe = run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import assert from 'node:assert/strict';\n" +
          "import { log } from 'node:console';\n" +
          "import { chromium } from 'playwright';\n" +
          "import { inspectExportFormats } from './compiled/export-job.js';\n" +
          "import { realpathSync } from 'node:fs';\n" +
          "import { fileURLToPath } from 'node:url';\n" +
          "import { createGraphEngine } from '@graphspotlight/engine';\n" +
          "import { cards, connections, cardPadding, createPackingLayout } from './compiled/subtree-packing.js';\n" +
          "import { inspectGraphJson, graphJsonPresets } from './compiled/graph-json.js';\n" +
          "import { arrangeServices } from './compiled/worker-layout.js';\n" +
          "import { inspectExportRequest } from './compiled/export-request-validation.js';\n" +
          "import { arrangeOverBudget } from './compiled/force-fallback.js';\n" +
          "import { inspectGraphMl, graphMlSample } from './compiled/graphml-exchange.js';\n" +
          "import { inspectGexf, gexfSample } from './compiled/gexf-exchange.js';\n" +
          "import { inspectGraphologyExport, inspectGraphologyPull } from './compiled/graphology-contracts.js';\n" +
          "import { inspectSemanticPublication } from './compiled/semantic-publishing.js';\n" +
          "import { inspectGeoPreflight } from './compiled/geo-preflight.js';\n" +
          "import { inspectAnalysisFreshness } from './compiled/analysis-freshness.js';\n" +
          "assert.ok(realpathSync(fileURLToPath(import.meta.resolve('@graphspotlight/core'))).startsWith(process.cwd() + '/node_modules/'));\n" +
          'assert.equal(inspectGraphJson(graphJsonPresets.Valid).nodeCount, 2);\n' +
          "assert.equal(inspectGraphJson(graphJsonPresets['Missing edge target']).code, 'MISSING_EDGE_TARGET');\n" +
          "const controller = new AbortController(); const output = await arrangeServices('cpu', controller.signal);\n" +
          "assert.equal(output.backend, 'cpu'); assert.ok(output.positions.every(({position}) => Number.isFinite(position?.x) && Number.isFinite(position?.y)));\n" +
          "controller.abort(); await assert.rejects(arrangeServices('cpu', controller.signal), { name: 'AbortError' });\n" +
          "assert.equal((await inspectExportRequest('invalid')).code, 'INVALID_INPUT');\n" +
          "const aborted = await inspectExportRequest('aborted'); assert.equal(aborted.code, 'ABORTED'); assert.equal(aborted.callerReason, 'The caller withdrew this export request.'); assert.equal(aborted.callerCause, 'The export filter changed while queued.'); assert.equal(aborted.callerCleanupIssues, 1);\n" +
          "assert.equal((await arrangeOverBudget('cpu')).report.fallbackReason, 'graph-too-large');\n" +
          "assert.ok(inspectGraphMl(graphMlSample).ok); assert.equal(inspectGraphMl(graphMlSample, 1).status.issues[0].code, 'GRAPHML_LIMIT');\n" +
          "assert.ok(inspectGexf(gexfSample).ok); assert.equal(inspectGexf(gexfSample, 1).status.issues[0].code, 'GEXF_LIMIT');\n" +
          "assert.equal(inspectGraphologyPull('Normal pull').unchanged.status, 'unchanged'); assert.equal(inspectGraphologyExport(false).report.samplesTruncated, true);\n" +
          "assert.equal(inspectSemanticPublication('projection', false).exactProjectedEdgeFound, true);\n" +
          "assert.equal(inspectSemanticPublication('aggregation', true).rejection.diagnostic.field, 'weight');\n" +
          "assert.equal(inspectGeoPreflight(false).adapter.status, 'detached'); assert.equal(inspectGeoPreflight(true).rejection.kind, 'options');\n" +
          "const cycle = inspectAnalysisFreshness('cycles').comparisons.find(({kind}) => kind === 'cycles').cycleEvidence;\n" +
          "assert.equal(cycle.componentLimitReached, true); assert.equal(cycle.edgeVisits, 2); assert.deepEqual(cycle.routes, [{componentIndex: 0, nodeIds: ['relay', 'store', 'relay'], edgeIds: ['commit', 'retry']}]);\n" +
          "const budget = inspectAnalysisFreshness('cycle-budget').comparisons.find(({kind}) => kind === 'cycles').cycleEvidence; assert.deepEqual(budget, {routes: [], edgeVisits: 1, workLimitReached: true, componentLimitReached: false});\n" +
          'const tree = createGraphEngine({ graph: { nodes: cards.map(({ id }) => ({ id })), edges: connections } });\n' +
          'tree.updateNodeMeasurements(cards.map(({id, width, height}) => ({id, width, height})));\n' +
          'const boundOf = async (mode) => (await tree.startLayout(createPackingLayout(mode), { measureNodes: { padding: cardPadding }, fitToView: false }).finished).result.bounds;\n' +
          "const treeBefore = await boundOf('interval'); const treeAfter = await boundOf('compact'); tree.destroy();\n" +
          'assert.equal(Math.round(treeBefore.width), 1141); assert.equal(Math.round(treeAfter.width), 916); assert.equal(treeBefore.height, treeAfter.height);\n' +
          'const exportProof = await inspectExportFormats(chromium.executablePath());\n' +
          'assert.ok(Object.values(exportProof.limits).every((value) => Number.isSafeInteger(value) && value > 0));\n' +
          "assert.deepEqual(exportProof.phases, ['launching', 'connecting', 'rendering', 'printing', 'complete']);\n" +
          "assert.equal(exportProof.manifest.networkRequests, 0); assert.equal(exportProof.manifest.png.scope, 'selection'); assert.equal(exportProof.manifest.png.pixelRatio, 2); assert.equal(exportProof.manifest.svg.empty, false);\n" +
          "assert.equal(exportProof.manifest.pdf.widthMm, 150); assert.equal(exportProof.manifest.pdf.heightMm, 105); assert.equal(exportProof.manifest.pdf.pagination, 'single-page-fit');\n" +
          "const letterProof = await inspectExportFormats(chromium.executablePath(), undefined, 'letter'); assert.equal(letterProof.manifest.pdf.widthMm, 215.9); assert.equal(letterProof.manifest.pdf.heightMm, 279.4); assert.equal(letterProof.manifest.networkRequests, 0);\n" +
          "assert.deepEqual(exportProof.artifacts.map(({format}) => format), ['png', 'svg', 'pdf']); assert.ok(exportProof.artifacts.every(({byteLength, sha256}) => byteLength > 200 && /^[0-9a-f]{64}$/.test(sha256)));\n" +
          "log(JSON.stringify({ result: 'passed', recipes: ['graph-json', 'worker-layout', 'force-fallback', 'export-request-validation', 'graphml-exchange', 'gexf-exchange', 'graphology-contracts', 'semantic-publishing', 'geo-preflight', 'analysis-freshness', 'subtree-packing', 'export-job'], compactTreeWidth: treeAfter.width, positions: output.positions.length, headless: { custom: exportProof, letter: letterProof } }));"
      ],
      consumer
    )
    const report = {
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      compiled: files,
      exactOptionalPropertyTypes: [exactOptionalRecipe],
      checkedValueSets: types.rows.size,
      runtime: JSON.parse(probe)
    }
    const evidence = path.join(root, 'dist/storybook-evidence')
    await mkdir(evidence, { recursive: true })
    await writeFile(
      path.join(evidence, 'packed-consumer.json'),
      JSON.stringify(report, null, 2) + '\n'
    )
    log(report)
  },
  {
    extraDependencies: [
      { name: 'graphology' },
      { name: 'graphology-types' },
      { name: 'elkjs' },
      { name: 'vue' },
      { name: 'playwright', from: path.join(root, 'packages/export-browser') }
    ]
  }
)
