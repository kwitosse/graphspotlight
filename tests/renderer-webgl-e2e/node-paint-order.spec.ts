import { expect, test, type Page } from '@playwright/test'

async function openOverlap(page: Page, renderer: string) {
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
  return page.evaluate(() => {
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
}

async function pixelAt(page: Page, x: number, y: number) {
  const image = await page.screenshot({
    clip: { x, y, width: 1, height: 1 },
    scale: 'css'
  })
  return page.evaluate(
    async (png) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(png)]))
      const context = new OffscreenCanvas(1, 1).getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    },
    [...image]
  )
}

for (const renderer of ['canvas', 'webgl']) {
  test(`picks the visible node at an overlapping pixel in ${renderer}`, async ({
    page
  }) => {
    const evidence = await openOverlap(page, renderer)
    expect(evidence.hit).toBe('upper')
    expect(await pixelAt(page, evidence.x, evidence.y)).toEqual([
      0, 0, 255, 255
    ])
  })

  test(`raises selected nodes in ${renderer} paint, picks and graph exports`, async ({
    page
  }) => {
    const location = await openOverlap(page, renderer)
    const evidence = await page.evaluate(async () => {
      const { engine, renderer } = window.__graphoraRendererComparison!
      const source = engine.snapshot()
      const view = engine.getViewport()
      const pick = () => {
        const hit = engine.pick({ x: view.width / 2 + 20, y: view.height / 2 })
        return hit?.type === 'node' ? hit.nodeId : null
      }
      engine.setInteractionState({ selectedNodeIds: ['lower'] })
      const defaultHit = pick()
      engine.setRaiseActiveItems(true)
      const raisedHit = pick()
      engine.render()

      const svg = renderer.exportSvg!({ scope: 'graph' }).svg
      const red = svg.indexOf('fill="#ff0000"')
      const blue = svg.indexOf('fill="#0000ff"')
      const png = renderer.exportImage!({ scope: 'graph', pixelRatio: 1 })
      const bitmap = await createImageBitmap(
        await (await fetch(png.dataUrl)).blob()
      )
      const context = new OffscreenCanvas(
        bitmap.width,
        bitmap.height
      ).getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const pixel = context.getImageData(
        Math.floor(bitmap.width / 2),
        Math.floor(bitmap.height / 2),
        1,
        1
      ).data
      return {
        defaultHit,
        raisedHit,
        svgOrder: blue >= 0 && blue < red,
        pngPixel: Array.from(pixel),
        sourceUnchanged:
          JSON.stringify(engine.snapshot()) === JSON.stringify(source),
        selected: engine.getInteractionState().selectedNodeIds
      }
    })
    expect(evidence).toEqual({
      defaultHit: 'upper',
      raisedHit: 'lower',
      svgOrder: true,
      pngPixel: [255, 0, 0, 255],
      sourceUnchanged: true,
      selected: ['lower']
    })
    expect(await pixelAt(page, location.x, location.y)).toEqual([
      255, 0, 0, 255
    ])
  })
}
