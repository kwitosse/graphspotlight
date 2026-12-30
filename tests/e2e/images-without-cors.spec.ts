import { expect, test, type Page } from '@playwright/test'
import { closeServers, read, serve } from './support/servers'

const picture = (color: string) => ({
  '/a.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`
})

/** A green image that everyone may read and a red one that nobody may. */
async function open(page: Page, options: string): Promise<void> {
  const free = await serve(picture('#00ff00'), {
    'access-control-allow-origin': '*'
  })
  const closed = await serve(picture('#ff0000'))
  const html = `<!doctype html>
<div id="graph" style="width: 400px; height: 300px"></div>
<script type="module">
  import * as lib from '/lib.js'
  const node = (id, x, image) => ({
    id,
    position: { x, y: 0 },
    attributes: { [lib.GRAPHORA_STYLE_ATTRIBUTE]: { image, radius: 40 } }
  })
  const renderer = new lib.CanvasGraphRenderer(${options})
  const engine = lib.createGraphEngine({
    graph: {
      nodes: [
        node('free', -60, '${free}/a.svg'),
        node('closed', 60, '${closed}/a.svg')
      ]
    },
    renderer
  })
  engine.mount(document.querySelector('#graph'))
  engine.render()
  window.download = async () => {
    const png = await renderer.exportImage({ scope: 'graph' })
    const svg = await renderer.exportSvg({ scope: 'graph' })
    return {
      png: png.dataUrl.slice(0, 15),
      left: png.assetFallbacks?.map(({ ownerId, reason }) => [ownerId, reason]),
      svg: svg.omittedVisuals.map(({ ownerId }) => ownerId)
    }
  }
</script>`
  await page.goto(
    await serve({
      '/': html,
      '/lib.js': await read('packages/standalone/dist/graphspotlight.js')
    })
  )
}

const download = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { download(): Promise<unknown> }).download()
  )

/** The color in the middle of a node. The canvas itself cannot be read. */
async function colorAt(page: Page, x: number): Promise<string> {
  const image = await page.locator('#graph').screenshot()
  return page.evaluate(
    async ([data, left]) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${data}`)).blob()
      )
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return [
        ...context.getImageData(
          (bitmap.width * left) / 400,
          bitmap.height / 2,
          1,
          1
        ).data
      ]
        .slice(0, 3)
        .join()
    },
    [image.toString('base64'), x] as const
  )
}

test.afterEach(closeServers)

test('says why an image is missing and what helps', async ({ page }) => {
  const warnings: string[] = []
  page.on('console', (message) => warnings.push(message.text()))
  await open(page, '')
  await expect.poll(() => colorAt(page, 140)).toBe('0,255,0')
  await expect.poll(() => warnings.join()).toContain('imagesWithoutCors: true')
  expect(await download(page)).toMatchObject({ left: [['closed', 'error']] })
})

test('shows the image when asked to, and exports leave it out', async ({
  page
}) => {
  await open(page, '{ imagesWithoutCors: true }')
  await expect.poll(() => colorAt(page, 140)).toBe('0,255,0')
  await expect.poll(() => colorAt(page, 260)).toBe('255,0,0')
  expect(await download(page)).toEqual({
    png: 'data:image/png;',
    left: [['closed', 'cors']],
    svg: ['closed']
  })
  // The page itself still shows it.
  await expect.poll(() => colorAt(page, 260)).toBe('255,0,0')
})
