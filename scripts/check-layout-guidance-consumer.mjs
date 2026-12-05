import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { withPackedConsumer } from './packed-consumer.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const profile = process.argv.includes('--profile')

await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts }) => {
    await copyFile(
      path.join(root, 'apps/storybook/src/recipes/layout-guidance.ts'),
      path.join(consumer, 'guidance.ts')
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
        'guidance.ts'
      ],
      consumer
    )
    const result = JSON.parse(
      run(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
import assert from 'node:assert/strict'
import { availableParallelism, cpus, release } from 'node:os'
import { performance } from 'node:perf_hooks'
import {
  compareGuidance, createGuidanceFixture, guidanceSeeds, guidanceShapes,
  runGuidanceLayout
} from './guidance.js'

const profile = ${profile}
const warmups = 3
const samples = 11
const cases = []
for (const shape of Object.keys(guidanceShapes)) {
  for (const seed of guidanceSeeds) {
    const fixture = createGuidanceFixture(shape, seed)
    const comparison = compareGuidance(shape, seed)
    assert.deepEqual(comparison, compareGuidance(shape, seed))
    assert.equal(comparison.inputQuality.pairs, 36)
    for (const { variant, quality, positions } of comparison.results) {
      assert.deepEqual(runGuidanceLayout(fixture, variant).positions
        .map(({ id, position }) => ({ id: String(id), position })), positions)
      assert.equal(quality.pairs, 36)
      assert.ok(Number.isFinite(quality.meanDrift))
      if (variant === 'preset') assert.equal(quality.overlaps, 0)
      const result = { shape, seed, variant, inputOverlaps: comparison.inputQuality.overlaps, quality }
      if (profile) {
        for (let i = 0; i < warmups; i++) runGuidanceLayout(fixture, variant)
        const times = []
        for (let i = 0; i < samples; i++) {
          const start = performance.now()
          runGuidanceLayout(fixture, variant)
          times.push(performance.now() - start)
        }
        times.sort((a, b) => a - b)
        result.solverMs = { min: times[0], median: times[Math.floor(samples / 2)], max: times.at(-1) }
      }
      cases.push(result)
    }
  }
}

console.log(JSON.stringify({
  cases,
  ...(profile && {
    profile: {
      stage: 'Layout construction and execution, CPU main thread in Node',
      excluded: ['SDK build and install', 'input construction', 'quality verification', 'rendering'],
      order: 'Serial by shape, seed and variant',
      node: process.version, os: process.platform, kernel: release(),
      arch: process.arch, cpuModel: cpus()[0]?.model ?? null,
      availableParallelism: availableParallelism(), warmups, samples
    }
  })
}))
`
        ],
        consumer
      )
    )
    const tarballs = artifacts.filter(
      ({ name }) =>
        name === '@graphspotlight/core' || name === '@graphspotlight/layouts'
    )
    process.stdout.write(
      JSON.stringify({ ...result, tarballs }, null, 2) + '\n'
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
