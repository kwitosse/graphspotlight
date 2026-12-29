import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { build } from 'esbuild'

/** More of them for a longer search: `GRAPHORA_PROPERTY_RUNS=100`. */
const RUNS = Number(process.env.GRAPHORA_PROPERTY_RUNS ?? 6)
const fromRepository = (path: string) =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url))

let code = ''
test.beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: [fromRepository('tests/e2e/fixtures/random-controls/main.ts')],
    // The packages are linked where the stories use them.
    nodePaths: [fromRepository('apps/storybook/node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    bundle: true,
    write: false,
    format: 'esm'
  })
  code = outputFiles[0]!.text
})

for (const part of [0, 1])
  test(`several controls stay in step with each other, part ${part + 1}`, async ({
    page
  }) => {
    test.setTimeout(30_000 + RUNS * 5_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    // Camera moves end at once, so a step is complete sooner.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.setContent('<!doctype html><body></body>')
    await page.addScriptTag({ type: 'module', content: code })
    await page.waitForFunction(() => 'explore' in window)
    for (let run = 0; run < RUNS; run++) {
      const seed = 1 + part * 10_000 + run
      const { problem, actions } = await page.evaluate(
        (seed) =>
          (
            window as unknown as {
              explore(
                seed: number
              ): Promise<{ problem: string; actions: string[] }>
            }
          ).explore(seed),
        seed
      )
      expect
        .soft([problem, ...errors].filter(Boolean), {
          message: `seed ${seed}: ${actions.join(', ')}`
        })
        .toEqual([])
    }
  })
