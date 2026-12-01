import { log } from 'node:console'
import assert from 'node:assert/strict'
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { withPackedConsumer } from './packed-consumer.mjs'
import { root } from './storybook-inventory.mjs'

const recipes = path.join(root, 'apps/storybook/src/recipes')
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await cp(recipes, path.join(consumer, 'recipes'), { recursive: true })
    const files = (await readdir(recipes)).filter((file) =>
      /\.tsx?$/.test(file)
    )
    assert.ok(files.length)
    run(
      process.execPath,
      [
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
        'react-jsx',
        '--outDir',
        'compiled',
        ...files.map((file) => 'recipes/' + file)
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
          "import { realpathSync } from 'node:fs';\n" +
          "import { fileURLToPath } from 'node:url';\n" +
          "import { inspectGraphJson, graphJsonPresets } from './compiled/graph-json.js';\n" +
          "import { arrangeServices } from './compiled/worker-layout.js';\n" +
          "import { inspectExportRequest } from './compiled/export-request-validation.js';\n" +
          "import { arrangeOverBudget } from './compiled/force-fallback.js';\n" +
          "import { inspectGraphMl, graphMlSample } from './compiled/graphml-exchange.js';\n" +
          "import { inspectGexf, gexfSample } from './compiled/gexf-exchange.js';\n" +
          "import { inspectGraphologyExport, inspectGraphologyPull } from './compiled/graphology-contracts.js';\n" +
          "assert.ok(realpathSync(fileURLToPath(import.meta.resolve('@graphspotlight/core'))).startsWith(process.cwd() + '/node_modules/'));\n" +
          'assert.equal(inspectGraphJson(graphJsonPresets.Valid).nodeCount, 2);\n' +
          "assert.equal(inspectGraphJson(graphJsonPresets['Missing edge target']).code, 'MISSING_EDGE_TARGET');\n" +
          "const controller = new AbortController(); const output = await arrangeServices('cpu', controller.signal);\n" +
          "assert.equal(output.backend, 'cpu'); assert.ok(output.positions.every(({position}) => Number.isFinite(position?.x) && Number.isFinite(position?.y)));\n" +
          "controller.abort(); await assert.rejects(arrangeServices('cpu', controller.signal), { name: 'AbortError' });\n" +
          "assert.equal((await inspectExportRequest('invalid')).code, 'INVALID_INPUT');\n" +
          "assert.equal((await inspectExportRequest('aborted')).code, 'ABORTED');\n" +
          "assert.equal((await arrangeOverBudget('cpu')).report.fallbackReason, 'graph-too-large');\n" +
          "assert.ok(inspectGraphMl(graphMlSample).ok); assert.equal(inspectGraphMl(graphMlSample, 1).status[0].code, 'GRAPHML_LIMIT');\n" +
          "assert.ok(inspectGexf(gexfSample).ok); assert.equal(inspectGexf(gexfSample, 1).status[0].code, 'GEXF_LIMIT');\n" +
          "assert.equal(inspectGraphologyPull('Normal pull').unchanged.status, 'unchanged'); assert.equal(inspectGraphologyExport(false).report.samplesTruncated, true);\n" +
          "log(JSON.stringify({ result: 'passed', recipes: ['graph-json', 'worker-layout', 'force-fallback', 'export-request-validation', 'graphml-exchange', 'gexf-exchange', 'graphology-contracts'], positions: output.positions.length }));"
      ],
      consumer
    )
    const report = {
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      compiled: files,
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
      { name: 'vue' }
    ]
  }
)
