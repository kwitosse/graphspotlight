import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await withPackedConsumer(
  root,
  async ({ consumer, run }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/layout-workbench.ts'),
      path.join(consumer, 'workbench.ts')
    )
    run(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--target',
        'ES2022',
        '--module',
        'NodeNext',
        'workbench.ts'
      ],
      consumer
    )
    process.stdout.write(
      run(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
      import assert from 'node:assert/strict'
      import { comparePlacementVariants, defaultPlacement, placementMatrix } from './workbench.js'
      const initial = comparePlacementVariants(defaultPlacement)
      for (const { choices } of placementMatrix) {
        for (const { id } of choices) {
          const run = comparePlacementVariants(id)
          assert.deepEqual(run, comparePlacementVariants(id))
          assert.deepEqual(run.fixture, initial.fixture)
          assert.equal(run.selected.positions.length, initial.fixture.nodes.length)
        }
      }
      assert.deepEqual(initial.selected.groups.at(-1), { label: 'Rank 2', nodeKeys: ['audit'] })
      assert.deepEqual(comparePlacementVariants('store-right').selected.options.rootIds, ['store'])
      assert.equal(comparePlacementVariants('compact').samePositions, true)
      assert.deepEqual(comparePlacementVariants('group-rings').selected.groups.at(-1), { label: 'Ring 1', nodeKeys: ['audit'] })
      console.log('Packed layout matrix: reproducible ranks, roots, subtree packing and group rings.')
    `
        ],
        consumer
      )
    )
  },
  {
    sdkTarballDirectory: process.env.GRAPHORA_SDK_TARBALLS,
    consumerDependencies: [
      '@graphspotlight/core',
      '@graphspotlight/layouts',
      'typescript'
    ]
  }
)
