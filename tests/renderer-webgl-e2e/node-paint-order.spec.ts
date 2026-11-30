import { expect, test } from '@playwright/test'

for (const renderer of ['canvas', 'webgl']) {
  test(`picks the visible node at an overlapping pixel in ${renderer}`, async ({
    page
  }) => {
    await page.goto(
      `/performance/renderer-comparison/?nodes=20&density=1&layout=main&renderer=${renderer}`
    )
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-ready', 'true')
    if (renderer === 'webgl') {
      test.skip(
        (await graph.getAttribute('data-backend')) !== 'webgl',
        'This Chromium build exposes no WebGL2 context.'
      )
    }
    const evidence = await page.evaluate(() => {
      const { engine } = window.__graphoraRendererComparison!
      engine.store.loadGraph({
        nodes: [
          {
            id: 'lower',
            position: { x: 0, y: 0 },
            attributes: { 'graphora:style': { radius: 50, fill: '#ff0000' } }
          },
          {
            id: 'upper',
            position: { x: 60, y: 0 },
            attributes: {
              'graphora:style': { radius: 50, shape: 'square', fill: '#0000ff' }
            }
          }
        ]
      })
      const viewport = engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
      engine.render()
      const x = Math.floor(viewport.width / 2 + 20)
      const y = Math.floor(viewport.height / 2)
      const pick = engine.pick({ x, y })
      const host = document.querySelector('#graph')!.getBoundingClientRect()
      return {
        x: x + host.left,
        y: y + host.top,
        hit: pick?.type === 'node' ? pick.nodeId : null
      }
    })
    expect(evidence.hit).toBe('upper')
    const image = await page.screenshot({
      clip: { x: evidence.x, y: evidence.y, width: 1, height: 1 },
      scale: 'css'
    })
    const pixel = await page.evaluate(
      async (png) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(png)]))
        const context = new OffscreenCanvas(1, 1).getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        return Array.from(context.getImageData(0, 0, 1, 1).data)
      },
      [...image]
    )
    expect(pixel).toEqual([0, 0, 255, 255])
  })
}
