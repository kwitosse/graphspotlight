import { log } from 'node:console'
import assert from 'node:assert/strict'
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { build } from 'esbuild'
import { chromium, expect } from '@playwright/test'
import { withPackedConsumer } from './packed-consumer.mjs'
import { catalog, inventory, readJson, root } from './storybook-inventory.mjs'
import { publicTypeValues } from './storybook-type-values.mjs'

const recipeDirectory = 'apps/storybook/src/recipes'
const recipes = path.join(root, recipeDirectory)
const compiledRecipes = './compiled/' + recipeDirectory

async function verifyInlineLabels(consumer) {
  const bundle = await build({
    absWorkingDir: consumer,
    bundle: true,
    write: false,
    metafile: true,
    stdin: {
      resolveDir: consumer,
      contents: `
        import { GraphStore } from '@graphspotlight/core'
        import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphspotlight/renderer'
        import { mountInlineNodeLabels } from '${compiledRecipes}/inline-node-labels.js'

        class SharedLabelStore extends GraphStore {
          applyBatch(operations, options) {
            const change = operations[0]
            // A shared label must also update its linked node atomically.
            // The linked record is missing from this host's graph.
            if (change?.type === 'update-node-label' && change.label?.startsWith('Shared ')) {
              operations = [...operations, { ...change, id: 'linked-gateway' }]
            }
            return super.applyBatch(operations, options)
          }
        }

        const host = document.querySelector('#graph')
        const status = document.querySelector('[role=status]')
        const gateway = { id: 'gateway', label: 'Gateway', position: { x: -75, y: 0 } }
        const archive = { id: 'archive', label: 'Archive' }
        const store = {
          rejection: () => new SharedLabelStore({ nodes: [gateway] }),
          unpositioned: () => new GraphStore({ nodes: [gateway, archive] }),
          styled: () => new GraphStore({ nodes: [
            gateway,
            {
              ...archive,
              position: { x: 0, y: 0 },
              attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { visible: false } }
            },
            {
              id: 'muted', label: 'Muted', position: { x: 60, y: 0 },
              attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { opacity: 0 } }
            },
            { id: 'relay', label: 'Relay', position: { x: 120, y: 0 } }
          ] })
        }[host.dataset.example]()
        document.querySelector('#remove').addEventListener('click', () => store.removeNode('gateway'))
        mountInlineNodeLabels(host, ({ message, gatewayLabel, version }) => {
          status.textContent = message
          host.dataset.label = gatewayLabel
          host.dataset.version = String(version)
        }, store)
      `
    }
  })
  const packedStore = Object.keys(bundle.metafile.inputs).find((file) =>
    file.endsWith('/@graphspotlight/core/dist/graph-store.js')
  )
  assert.ok(packedStore?.startsWith('node_modules/'), packedStore)

  const browser = await chromium.launch()
  async function openFixture(example) {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setContent(`
      <div id="graph" role="region" aria-label="Graph" tabindex="0"
        data-example="${example}" style="position:relative;width:500px;height:240px"></div>
      <button id="remove" type="button">Remove Gateway</button>
      <p role="status"></p>
    `)
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    return {
      page,
      errors,
      graph: page.getByRole('region', { name: 'Graph' }),
      status: page.getByRole('status')
    }
  }
  try {
    const { page, errors, graph, status } = await openFixture('rejection')
    const draft = page.getByRole('textbox', { name: 'Label for Gateway' })
    const version = Number(await graph.getAttribute('data-version'))
    await graph.focus()
    await page.keyboard.press('F2')
    await draft.fill('Shared dispatch')
    await page.keyboard.press('Enter')
    await expect(status).toHaveText(
      'The store rejected the label change. Node id "linked-gateway" does not exist. Edit the draft and try again.'
    )
    await expect(draft).toBeFocused()
    await expect(draft).toHaveValue('Shared dispatch')
    await expect(graph).toHaveAttribute('data-label', 'Gateway')
    await expect(graph).toHaveAttribute('data-version', String(version))

    await draft.fill('Local dispatch')
    await page.keyboard.press('Enter')
    await expect(status).toHaveText('Label saved.')
    await expect(graph).toBeFocused()
    await expect(graph).toHaveAttribute('data-label', 'Local dispatch')
    await expect(graph).toHaveAttribute('data-version', String(version + 1))
    await expect(draft).toHaveCount(0)
    assert.deepEqual(errors, [])
    await page.close()

    for (const useArrow of [false, true]) {
      const { page, errors, graph, status } = await openFixture('unpositioned')
      const draft = page.getByRole('textbox', { name: 'Label for Archive' })
      await page.getByRole('button', { name: 'Remove Gateway' }).click()
      await expect(graph).toHaveAttribute('data-label', 'Removed')
      await page.keyboard.press('Shift+Tab')
      await expect(graph).toBeFocused()
      if (useArrow) {
        await page.keyboard.press('ArrowRight')
        await expect(status).toHaveText(
          'Focused Archive. Press F2 to edit its label.'
        )
      }
      await page.keyboard.press('F2')
      await expect(draft).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(graph).toBeFocused()

      // The engine presents the unpositioned node at world origin.
      const canvas = graph.locator('canvas').first()
      const bounds = await canvas.boundingBox()
      assert.ok(bounds)
      await canvas.dblclick({
        position: { x: bounds.width / 2, y: bounds.height / 2 }
      })
      await expect(draft).toBeFocused()
      assert.deepEqual(errors, [])
      await page.close()
    }

    const styled = await openFixture('styled')
    await styled.graph.focus()
    await styled.page.keyboard.press('ArrowRight')
    await expect(styled.status).toHaveText(
      'Focused Relay. Press F2 to edit its label.'
    )
    await styled.page.keyboard.press('F2')
    await expect(
      styled.page.getByRole('textbox', { name: 'Label for Relay' })
    ).toBeFocused()
    assert.deepEqual(styled.errors, [])
    return {
      rejection: {
        result: 'passed',
        rejection: 'UNKNOWN_NODE_ID',
        retry: 'saved'
      },
      keyboardVisibility: {
        result: 'passed',
        unpositioned: ['F2', 'ArrowRight + F2', 'double-click'],
        excluded: ['visible: false', 'opacity: 0']
      }
    }
  } finally {
    await browser.close()
  }
}

async function verifyPackedGroups(consumer) {
  const bundle = await build({
    absWorkingDir: consumer,
    bundle: true,
    write: false,
    metafile: true,
    stdin: {
      resolveDir: consumer,
      contents: `
        import { mountPackedGroups } from '${compiledRecipes}/packed-groups.js'

        const mounted = mountPackedGroups(document.querySelector('#inventory'), {
          graph: {
            nodes: [
              { id: 7, label: 'API', position: { x: -40, y: 13 }, data: 9 },
              { id: 'db', label: 'DB', position: { x: 60, y: -8 }, data: 1 }
            ],
            edges: [{ id: 'query', source: 7, target: 'db', directed: true }]
          },
          groups: [
            { id: 'platform', label: 'Platform' },
            { id: 'orders', label: 'Orders', parentId: 'platform', nodeIds: ['7', 'db'] }
          ],
          weight: (node) => node.data
        })
        window.sourceSnapshot = mounted.sourceSnapshot
      `
    }
  })
  const inputs = Object.keys(bundle.metafile.inputs)
  for (const module of [
    'engine/dist/graph-engine.js',
    'renderer/dist/canvas-renderer.js'
  ])
    assert.ok(
      inputs.some(
        (file) =>
          file.startsWith('node_modules/') &&
          file.endsWith('/@graphspotlight/' + module)
      ),
      'Expected packed module ' + module
    )
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setContent('<div id="inventory" style="width: 500px"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const readSource = () => page.evaluate(() => globalThis.sourceSnapshot())
    const source = await readSource()
    assert.deepEqual(
      source.nodes.map(({ id, position }) => ({ id, position })),
      [
        { id: 7, position: { x: -40, y: 13 } },
        { id: 'db', position: { x: 60, y: -8 } }
      ]
    )
    const button = (name) => page.getByRole('button', { name, exact: true })
    await button('Packed circles').press('Enter')
    await button('Platform').press('Enter')
    await button('Orders').press('Enter')
    await button('API').press('Space')
    await expect(button('API')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('status')).toHaveText(
      'Selected API (source ID 7).'
    )
    assert.deepEqual(await readSource(), source)
    await button('Reset to overview').press('Enter')
    await expect(page.getByRole('heading', { name: 'Inventory' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('region', { name: 'Grouped topology' }).locator('canvas')
    ).toBeVisible()
    assert.deepEqual(await readSource(), source)
    assert.deepEqual(errors, [])
    return {
      result: 'passed',
      selectedSourceId: 7,
      sourcePositions: 'preserved'
    }
  } finally {
    await browser.close()
  }
}

await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    // Preserve the paths used when story recipes are copied with shared helpers.
    const consumerRecipes = path.join(consumer, recipeDirectory)
    await cp(recipes, consumerRecipes, { recursive: true })
    const temporalWindow = 'examples/shared/temporal-window.ts'
    const consumerTemporalWindow = path.join(consumer, temporalWindow)
    await mkdir(path.dirname(consumerTemporalWindow), { recursive: true })
    await cp(path.join(root, temporalWindow), consumerTemporalWindow)
    await cp(
      path.join(root, 'examples/vanilla/subtree-packing/src/recipe.ts'),
      path.join(consumerRecipes, 'subtree-packing.ts')
    )
    await cp(
      path.join(root, 'examples/vanilla/centrality-comparison/src/recipe.ts'),
      path.join(consumerRecipes, 'centrality-comparison.ts')
    )
    const files = (await readdir(consumerRecipes)).filter((file) =>
      /\.tsx?$/.test(file)
    )
    assert.ok(files.length)
    const types = publicTypeValues(
      inventory(),
      readJson(path.join(catalog, 'coverage/type-values.json'))
    )
    await writeFile(
      path.join(consumerRecipes, 'public-type-values.ts'),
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
    const exactOptionalRecipes = [
      'priority-force.ts',
      'selection-resize.ts',
      'team-reroot.ts',
      'analysis-freshness.ts',
      'lazy-group-loading.tsx'
    ]
    run(
      process.execPath,
      [
        ...compilerArgs,
        '--exactOptionalPropertyTypes',
        '--noEmit',
        ...exactOptionalRecipes.map((file) => recipeDirectory + '/' + file)
      ],
      consumer
    )
    run(
      process.execPath,
      [
        ...compilerArgs,
        '--rootDir',
        '.',
        '--outDir',
        'compiled',
        ...files.map((file) => recipeDirectory + '/' + file),
        recipeDirectory + '/public-type-values.ts'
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
          `import { inspectExportFormats } from '${compiledRecipes}/export-job.js';\n` +
          "import { realpathSync } from 'node:fs';\n" +
          "import { fileURLToPath } from 'node:url';\n" +
          "import { createGraphEngine } from '@graphspotlight/engine';\n" +
          `import { cards, connections, cardPadding, createPackingLayout } from '${compiledRecipes}/subtree-packing.js';\n` +
          `import { compareDistrictCentrality } from '${compiledRecipes}/centrality-comparison.js';\n` +
          `import { inspectServiceCores } from '${compiledRecipes}/k-core.js';\n` +
          `import { inspectGraphJson, graphJsonPresets } from '${compiledRecipes}/graph-json.js';\n` +
          `import { arrangeServices } from '${compiledRecipes}/worker-layout.js';\n` +
          `import { inspectExportRequest } from '${compiledRecipes}/export-request-validation.js';\n` +
          `import { arrangeOverBudget } from '${compiledRecipes}/force-fallback.js';\n` +
          `import { inspectGraphMl, graphMlSample } from '${compiledRecipes}/graphml-exchange.js';\n` +
          `import { inspectGexf, gexfSample } from '${compiledRecipes}/gexf-exchange.js';\n` +
          `import { inspectGraphologyExport, inspectGraphologyPull } from '${compiledRecipes}/graphology-contracts.js';\n` +
          `import { inspectSemanticPublication } from '${compiledRecipes}/semantic-publishing.js';\n` +
          `import { inspectGeoPreflight } from '${compiledRecipes}/geo-preflight.js';\n` +
          `import { inspectAnalysisFreshness } from '${compiledRecipes}/analysis-freshness.js';\n` +
          `import { analyzeNetwork } from '${compiledRecipes}/network-outage-model.js';\n` +
          `import { runPriorityForce } from '${compiledRecipes}/priority-force.js';\n` +
          "assert.ok(realpathSync(fileURLToPath(import.meta.resolve('@graphspotlight/layouts/browser'))).startsWith(process.cwd() + '/node_modules/'));\n" +
          "const [regular, heavy] = await Promise.all([1, 4].map(mass => runPriorityForce(mass, 0.4, 'cpu')));\n" +
          'assert.equal(heavy.nodes[0].moved, 0); assert.ok(regular.nodes[1].moved > 1); assert.ok(Math.abs(regular.nodes[1].moved - 4 * heavy.nodes[1].moved) < 1e-10); assert.equal(heavy.nodes[2].moved, regular.nodes[2].moved);\n' +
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
          "const comparison = compareDistrictCentrality(); assert.equal(comparison.centrality.status, 'complete'); assert.equal(comparison.rows.find(({ name }) => name === 'Transfer').betweenness, 0.5);\n" +
          "const limited = compareDistrictCentrality(50); assert.equal(limited.centrality.status, 'incomplete'); assert.equal(limited.centrality.reason, 'work'); assert.ok(limited.rows.every(({ betweenness, harmonicReachability }) => betweenness === null && harmonicReachability === null));\n" +
          "assert.ok(realpathSync(fileURLToPath(import.meta.resolve('@graphspotlight/analytics'))).startsWith(process.cwd() + '/node_modules/'));\n" +
          "for (const [outage, minutes, flow, reachesD] of [[null, 2, 7, true], ['sa', 5, 3, false], ['at', 5, 3, true]]) { const { targets: { T, D } } = analyzeNetwork(outage); assert.equal(T.reachable, true); assert.equal(T.route.totalWeight, minutes); assert.equal(T.throughput, flow); assert.equal(D.reachable, reachesD); }\n" +
          "const cores = inspectServiceCores(); assert.equal(cores.analysis.maxCore, 2); assert.deepEqual([0, 1, 2].map((k) => cores.selectCore(k).members.length), [6, 5, 3]); assert.deepEqual(cores.selectCore(2).graph.edges.map(({ id }) => id), ['request', 'reserve', 'status']);\n" +
          'const exportProof = await inspectExportFormats(chromium.executablePath());\n' +
          'assert.ok(Object.values(exportProof.limits).every((value) => Number.isSafeInteger(value) && value > 0));\n' +
          "assert.deepEqual(exportProof.phases, ['launching', 'connecting', 'rendering', 'printing', 'complete']);\n" +
          "assert.equal(exportProof.manifest.networkRequests, 0); assert.equal(exportProof.manifest.png.scope, 'selection'); assert.equal(exportProof.manifest.png.pixelRatio, 2); assert.equal(exportProof.manifest.svg.empty, false);\n" +
          "assert.equal(exportProof.manifest.pdf.widthMm, 150); assert.equal(exportProof.manifest.pdf.heightMm, 105); assert.equal(exportProof.manifest.pdf.pagination, 'single-page-fit');\n" +
          "const letterProof = await inspectExportFormats(chromium.executablePath(), undefined, 'letter'); assert.equal(letterProof.manifest.pdf.widthMm, 215.9); assert.equal(letterProof.manifest.pdf.heightMm, 279.4); assert.equal(letterProof.manifest.networkRequests, 0);\n" +
          "assert.deepEqual(exportProof.artifacts.map(({format}) => format), ['png', 'svg', 'pdf']); assert.ok(exportProof.artifacts.every(({byteLength, sha256}) => byteLength > 200 && /^[0-9a-f]{64}$/.test(sha256)));\n" +
          "log(JSON.stringify({ result: 'passed', recipes: ['graph-json', 'worker-layout', 'force-fallback', 'export-request-validation', 'graphml-exchange', 'gexf-exchange', 'graphology-contracts', 'semantic-publishing', 'geo-preflight', 'analysis-freshness', 'subtree-packing', 'centrality-comparison', 'k-core', 'export-job', 'network-outage'], compactTreeWidth: treeAfter.width, positions: output.positions.length, headless: { custom: exportProof, letter: letterProof } }));"
      ],
      consumer
    )
    const runtime = JSON.parse(probe)
    runtime.groupAssignment = JSON.parse(
      run(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
        import assert from 'node:assert/strict'
        import { realpathSync } from 'node:fs'
        import { fileURLToPath } from 'node:url'
        import { reconcileGraph } from '@graphspotlight/core'
        import { createGroupAssignmentExample } from '${compiledRecipes}/group-selection.js'
        const installed = realpathSync(fileURLToPath(import.meta.resolve('@graphspotlight/editing')))
        assert.ok(installed.startsWith(process.cwd() + '/node_modules/'), installed)
        const { store, assignment } = createGroupAssignmentExample()
        const before = store.snapshot()
        const edges = store.getEdges()
        assignment.select(['1', 'cache'])
        assert.equal(assignment.propose('staging').status, 'preview')
        const rejection = assignment.select([1, 'no-such-service', 'cache'])
        assert.equal(rejection.status, 'invalid')
        assert.match(rejection.message, /no-such-service/)
        assert.deepEqual(assignment.selection(), { source: [1, 'cache'], visible: [1, 'cache'] })
        assert.deepEqual(assignment.confirm(), rejection)
        assert.deepEqual(assignment.propose('billing'), rejection)
        assert.deepEqual(store.snapshot(), before)
        assert.equal(assignment.getHistory().undoCount, 0)
        assert.equal(assignment.select(['1', 'cache']).status, 'selected')
        assert.equal(assignment.confirm().status, 'empty')
        assert.deepEqual(assignment.propose('billing').preview.moves, [{ id: 1, from: null }, { id: 'cache', from: 'staging' }])
        assert.equal(assignment.confirm().status, 'applied')
        assert.equal(assignment.getHistory().undoCount, 1)
        reconcileGraph(store, { nodes: [{ id: 'audit', label: 'Host audit' }] }, { mode: 'upsert' })
        assert.ok(assignment.undo().ok)
        assert.equal(store.getNode('audit').label, 'Host audit')
        assert.equal(store.getNode('cache').attributes.parent, 'staging')
        assert.ok(assignment.redo().ok)
        assert.equal(store.getNode(1).attributes.parent, 'billing')
        assert.deepEqual(store.getEdges(), edges)
        assignment.dispose()
        console.log(JSON.stringify({ result: 'passed', moved: [1, 'cache'], invalidSelection: 'rejected', unrelatedHostEdit: 'preserved' }))
      `
        ],
        consumer
      )
    )
    runtime.packedGroups = await verifyPackedGroups(consumer)
    const inlineLabels = await verifyInlineLabels(consumer)
    runtime.inlineLabelRejection = inlineLabels.rejection
    runtime.inlineLabelKeyboardVisibility = inlineLabels.keyboardVisibility
    const report = {
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      compiled: files,
      exactOptionalPropertyTypes: exactOptionalRecipes,
      checkedValueSets: types.rows.size,
      runtime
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
      { name: '@types/leaflet', from: catalog },
      { name: 'playwright', from: path.join(root, 'packages/export-browser') }
    ]
  }
)
