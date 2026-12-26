import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'esbuild'

const require = createRequire(import.meta.url)
const font = require
  .resolve('vitepress')
  .replace(/dist.*$/, 'dist/client/theme-default/fonts/inter-roman-latin.woff2')

/** A page whose only font arrives when the returned function is called. */
async function openWithHeldFont(page: Page, renderer: 'canvas' | 'webgl') {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { createGraphEngine } from '@graphspotlight/engine'
        import { createGraphRenderer } from '@graphspotlight/renderer-webgl'
        const engine = createGraphEngine({
          graph: {
            nodes: [
              { id: 'a', label: 'Wide mill www', position: { x: -70, y: 0 } },
              { id: 'b', label: 'iiiii lilli', position: { x: 70, y: 0 } }
            ],
            edges: [{ id: 'e', source: 'a', target: 'b', label: 'Will it fit?' }]
          },
          renderer: createGraphRenderer({ renderer: '${renderer}' }),
          theme: { label: { fontFamily: 'Late, monospace' } }
        })
        engine.mount(document.getElementById('graph'))
        engine.render()`,
      loader: 'ts',
      resolveDir: fileURLToPath(
        new URL('../../apps/storybook/src', import.meta.url)
      )
    },
    bundle: true,
    write: false,
    format: 'esm'
  })
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/late-font*', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('.woff2')) {
      await held
      await route.fulfill({
        contentType: 'font/woff2',
        body: await readFile(font)
      })
    } else if (path.endsWith('.js'))
      await route.fulfill({
        contentType: 'text/javascript',
        body: outputFiles[0]!.text
      })
    else
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>
          @font-face { font-family: Late; src: url(/late-font.woff2) }
          #graph { width: 400px; height: 240px }
          </style><div id="graph"></div>
          <script type="module" src="/late-font.js"></script>`
      })
  })
  // The load event waits for the font.
  await page.goto('/late-font', { waitUntil: 'commit' })
  return release
}

for (const renderer of ['canvas', 'webgl'] as const)
  test(`names are drawn again when their web font arrives (${renderer})`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const picture = async () =>
      (
        await page.locator('#graph').screenshot({ animations: 'allow' })
      ).toString('base64')
    // The screenshot of Playwright waits for fonts, so read the canvas while
    // the font is held.
    const drawn = () =>
      page
        .locator('#graph canvas')
        .last()
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const release = await openWithHeldFont(page, renderer)
    await expect(page.locator('#graph canvas').first()).toBeAttached()
    await page.waitForTimeout(500)
    const before = await drawn()
    release()
    await expect
      .poll(() => page.evaluate(() => document.fonts.check('12px Late')))
      .toBe(true)
    if (renderer === 'canvas') await expect.poll(drawn).not.toBe(before)
    await page.waitForTimeout(300)
    const late = await picture()

    // The same picture as with a font that was there from the start.
    const early = await page.context().newPage()
    ;(await openWithHeldFont(early, renderer))()
    await early.waitForTimeout(800)
    expect(
      (await early.locator('#graph').screenshot()).toString('base64')
    ).toBe(late)
    await early.close()
    expect(errors).toEqual([])
  })
