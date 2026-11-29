import assert from 'node:assert/strict'
import process from 'node:process'
import { log } from 'node:console'
import { createHash } from 'node:crypto'
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'
import {
  checkFrameworkArtifacts,
  frameworkArtifactConsumers
} from './framework-artifact-check.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const [reportFile, tarballDirectory] = process.argv.slice(2)
await withPackedConsumer(
  root,
  async ({
    consumer,
    run,
    packages,
    artifacts,
    externalSources,
    versionChecks,
    installation,
    installConsumer
  }) => {
    const nodePackages = packages.filter(
      ({ name }) => !Object.hasOwn(frameworkArtifactConsumers, name)
    )
    await copyFile(
      path.join(root, 'scripts/artifact-consumer.mjs'),
      path.join(consumer, 'consumer.mjs')
    )
    const authorSources = []
    for (const filename of ['custom-layouts.ts', 'custom-layouts.types.ts']) {
      await copyFile(
        path.join(root, 'examples/shared', filename),
        path.join(consumer, filename)
      )
      authorSources.push({
        path: `examples/shared/${filename}`,
        sha256: createHash('sha256')
          .update(await readFile(path.join(consumer, filename)))
          .digest('hex')
      })
    }
    await copyFile(
      path.join(root, 'scripts/layout-author-consumer.mjs'),
      path.join(consumer, 'layout-author-consumer.mjs')
    )
    // Compile the unchanged application-owned modules against installed tarballs.
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--target',
        'ES2022',
        '--outDir',
        'author-build',
        'custom-layouts.ts',
        'custom-layouts.types.ts'
      ],
      consumer
    )
    const oldNames = process.env.GRAPHORA_CONSUMER_PACKAGES
    process.env.GRAPHORA_CONSUMER_PACKAGES = JSON.stringify(
      nodePackages.map(({ name }) => name)
    )
    let result
    const freshImports = []
    let windowProbe
    let adversarialWindow
    try {
      for (const { name } of nodePackages)
        freshImports.push(
          JSON.parse(run(process.execPath, ['consumer.mjs', name], consumer))
        )
      result = JSON.parse(run(process.execPath, ['consumer.mjs'], consumer))
      process.env.GRAPHORA_WINDOW_PROBE = 'undefined'
      windowProbe = JSON.parse(
        run(
          process.execPath,
          ['consumer.mjs', '@graphspotlight/layouts'],
          consumer
        )
      )
      assert.ok(
        windowProbe.windowReads > 0,
        'Window feature probe positive control was not reached'
      )
      process.env.GRAPHORA_WINDOW_PROBE = 'throw'
      try {
        run(
          process.execPath,
          ['consumer.mjs', '@graphspotlight/layouts'],
          consumer
        )
        throw new Error('Expected adversarial getter incompatibility')
      } catch (error) {
        assert.match(String(error.stderr), /Adversarial window getter/)
        adversarialWindow = 'incompatible: d3-timer typeof window feature probe'
      }
    } finally {
      delete process.env.GRAPHORA_WINDOW_PROBE
      if (oldNames === undefined) delete process.env.GRAPHORA_CONSUMER_PACKAGES
      else process.env.GRAPHORA_CONSUMER_PACKAGES = oldNames
    }
    await writeFile(
      path.join(consumer, 'consumer.ts'),
      `import { createGraphStore } from '@graphspotlight/core';\nimport { shortestPath } from '@graphspotlight/analytics';\nimport { createForceLayout } from '@graphspotlight/layouts';\nimport { Graph } from '@graphspotlight/react';\nimport { createElement } from 'react';\nimport { renderToString } from 'react-dom/server';\nconst snapshot = createGraphStore({ nodes: [{ id: 'a' }] }).snapshot();\nconst positions = createForceLayout().run(snapshot).positions;\nconst path: readonly (string | number)[] | null = shortestPath(snapshot, 'a', 'a');\nrenderToString(createElement(Graph, { graph: { nodes: [] } }));\nconsole.log(positions, path);\n`
    )
    const typingFile = path.join(consumer, 'consumer.ts')
    const publicImports = nodePackages
      .map(
        ({ name }, index) =>
          `import * as Package${index} from '${name}'; void Package${index};`
      )
      .join('\n')
    await writeFile(
      typingFile,
      `${publicImports}\n${await readFile(typingFile, 'utf8')}`
    )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--noEmit',
        '--strict',
        '--module',
        'NodeNext',
        '--moduleResolution',
        'NodeNext',
        '--target',
        'ES2022',
        'consumer.ts'
      ],
      consumer
    )
    const frameworks = await checkFrameworkArtifacts({
      root,
      run,
      installConsumer
    })
    const report = {
      schemaVersion: 1,
      revision: run('git', ['rev-parse', 'HEAD']).trim(),
      sourceDirty: run('git', ['status', '--porcelain']).trim().length > 0,
      lockfileSha256: createHash('sha256')
        .update(await readFile(path.join(root, 'pnpm-lock.yaml')))
        .digest('hex'),
      node: process.version,
      packageManager: run('pnpm', ['--version']).trim(),
      installation,
      artifacts,
      versionChecks,
      externalSources,
      result,
      freshImports,
      windowProbe,
      adversarialWindow,
      frameworks,
      types: {
        status: 'passed',
        arguments: [
          '--noEmit',
          '--strict',
          '--module',
          'NodeNext',
          '--moduleResolution',
          'NodeNext',
          '--target',
          'ES2022'
        ],
        skipLibCheck: false,
        lib: 'TypeScript defaults include DOM; not a DOM-free declaration contract'
      },
      registry: 'no consumer registry fallback',
      customLayoutAuthoring: {
        status: result.customLayoutAuthoring.status,
        sources: authorSources,
        types:
          'strict NodeNext compile against installed package declarations, without skipLibCheck'
      },
      serverExport: 'not tested or provided by this check'
    }
    if (reportFile)
      await writeFile(
        path.resolve(reportFile),
        `${JSON.stringify(report, null, 2)}\n`
      )
    log(JSON.stringify(report, null, 2))
  },
  {
    packageManager: process.env.GRAPHORA_CONSUMER_PACKAGE_MANAGER ?? 'pnpm',
    sdkTarballDirectory: tarballDirectory && path.resolve(tarballDirectory),
    // Seed app-provided peers from the frozen workspace for offline installs.
    extraDependencies: [
      'vue',
      ...Object.values(frameworkArtifactConsumers).flatMap(({ peers }) => peers)
    ].map((name) => ({ name, from: root }))
  }
)
