import { expect, test, type Page } from '@playwright/test'

const base =
  '/performance/renderer-comparison/?nodes=300&density=1.8&layout=main'

async function open(page: Page, query: string): Promise<void> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1000, height: 760 })
  await page.goto(`${base}&${query}`)
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true', {
    timeout: 30_000
  })
  expect(errors).toEqual([])
}

async function backend(page: Page): Promise<string | null> {
  return page.locator('#graph').getAttribute('data-backend')
}

for (const renderer of ['canvas', 'webgl', 'webgl&webgl=off']) {
  test(`updates surfaces and picking on live DPR changes with ${renderer}`, async ({
    page
  }) => {
    await open(page, `renderer=${renderer}`)
    const expectsWebGL = renderer === 'webgl'
    if (expectsWebGL) {
      test.skip(
        (await backend(page)) !== 'webgl',
        'This Chromium build exposes no WebGL2 context.'
      )
    }

    const size = await page.evaluate(() => {
      const viewport = window.__graphoraRendererComparison!.engine.getViewport()
      return { width: viewport.width, height: viewport.height }
    })
    const cdp = await page.context().newCDPSession(page)
    for (const ratio of [1, 2, 1]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1000,
        height: 760,
        deviceScaleFactor: ratio,
        mobile: false
      })
      // Refresh Chromium's media queries after setting DPR via CDP.
      await page.emulateMedia({ colorScheme: ratio === 2 ? 'dark' : 'light' })
      await expect
        .poll(() =>
          page.evaluate(() => {
            const { engine } = window.__graphoraRendererComparison!
            const viewport = engine.getViewport()
            const node = engine.snapshot().nodes[7]
            const position = node.position!
            const pick = engine.pick({
              x:
                (position.x - viewport.center.x) * viewport.zoom +
                viewport.width / 2,
              y:
                (position.y - viewport.center.y) * viewport.zoom +
                viewport.height / 2
            })
            const surfaces = Array.from(
              document.querySelectorAll<HTMLCanvasElement>('#graph canvas')
            ).filter((canvas) => canvas.getClientRects().length > 0)
            return {
              ratio: devicePixelRatio,
              hit: pick?.type === 'node' && pick.nodeId === node.id,
              size: [viewport.width, viewport.height],
              surfaces: surfaces.map((canvas) => [
                canvas.width,
                canvas.height,
                canvas.clientWidth,
                canvas.clientHeight
              ])
            }
          })
        )
        .toEqual({
          ratio,
          hit: true,
          size: [size.width, size.height],
          surfaces: Array.from({ length: expectsWebGL ? 2 : 1 }, () => [
            Math.round(size.width * ratio),
            Math.round(size.height * ratio),
            size.width,
            size.height
          ])
        })
    }
  })
}

test.describe('optional WebGL renderer', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 'renderer=webgl')
    test.skip(
      (await backend(page)) !== 'webgl',
      'This Chromium build exposes no WebGL2 context.'
    )
  })

  test('paints the same graph as Canvas within a small pixel tolerance', async ({
    page,
    browser
  }) => {
    const webgl = await page.locator('#graph').screenshot()
    const canvasPage = await browser.newPage()
    await open(canvasPage, 'renderer=canvas')
    expect(await backend(canvasPage)).toBe('canvas')
    const canvas = await canvasPage.locator('#graph').screenshot()
    await canvasPage.close()
    const diff = await page.evaluate(
      async ([a, b]) => {
        const decode = async (base64: string) => {
          const bitmap = await createImageBitmap(
            await (await fetch(`data:image/png;base64,${base64}`)).blob()
          )
          const surface = new OffscreenCanvas(bitmap.width, bitmap.height)
          const context = surface.getContext('2d')!
          context.drawImage(bitmap, 0, 0)
          return context.getImageData(0, 0, bitmap.width, bitmap.height)
        }
        const [left, right] = await Promise.all([decode(a), decode(b)])
        if (left.width !== right.width || left.height !== right.height)
          return { sizeMismatch: true, ink: 0, differing: 1 }
        let ink = 0,
          differing = 0
        for (let i = 0; i < left.data.length; i += 4) {
          const delta =
            Math.abs(left.data[i] - right.data[i]) +
            Math.abs(left.data[i + 1] - right.data[i + 1]) +
            Math.abs(left.data[i + 2] - right.data[i + 2])
          const background =
            right.data[i] > 240 &&
            right.data[i + 1] > 240 &&
            right.data[i + 2] > 240
          if (!background) ink++
          if (delta > 96) differing++
        }
        return { sizeMismatch: false, ink, differing: differing / ink }
      },
      [webgl.toString('base64'), canvas.toString('base64')] as const
    )
    expect(diff.sizeMismatch).toBe(false)
    expect(diff.ink).toBeGreaterThan(5_000)
    // Anti-aliasing differs between MSAA/SDF and Skia; geometry and colors must not.
    expect(diff.differing).toBeLessThan(0.12)
  })

  test('picks nodes through the shared Canvas picking path', async ({
    page
  }) => {
    const picked = await page.evaluate(() => {
      const { engine } = window.__graphoraRendererComparison!
      const viewport = engine.getViewport()
      const node = engine.snapshot().nodes[7]
      const position = node.position!
      const result = engine.pick({
        x:
          (position.x - viewport.center.x) * viewport.zoom + viewport.width / 2,
        y:
          (position.y - viewport.center.y) * viewport.zoom + viewport.height / 2
      })
      return {
        expected: node.id,
        result: result?.type === 'node' ? result.nodeId : null
      }
    })
    expect(picked.result).toBe(picked.expected)
  })

  test('reuses GPU buffers while panning and exports through Canvas', async ({
    page
  }) => {
    await page.goto(`${base}&renderer=webgl&frames=12`)
    await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000
    })
    await page.getByRole('button', { name: 'Run render workload' }).click()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-workload-ready',
      'true',
      { timeout: 30_000 }
    )
    const evidence = await page.evaluate(
      () => window.__GRAPHORA_RENDERER_COMPARISON__
    )
    expect(evidence?.backend).toBe('webgl')
    expect(evidence?.panReusedBuffers).toBe(true)
    expect(evidence?.pan?.frames).toBeGreaterThanOrEqual(10)
    const exported = await page.evaluate(() => {
      const image = window.__graphoraRendererComparison!.renderer.exportImage!()
      return {
        type: image.type,
        width: image.width,
        prefix: image.dataUrl.slice(0, 22)
      }
    })
    expect(exported).toMatchObject({
      type: 'image/png',
      prefix: 'data:image/png;base64,'
    })
    expect(exported.width).toBeGreaterThan(100)
  })

  test('zooms with the uploaded buffers and paints what a rebuild paints', async ({
    page
  }) => {
    const compare = (zoom: number) =>
      page.evaluate(async (factor) => {
        const { engine, renderer } = window.__graphoraRendererComparison!
        const webgl = renderer as unknown as {
          getFrameReport(): { reusedBuffers: boolean }
        }
        const surface = Array.from(
          document.querySelectorAll<HTMLCanvasElement>('#graph canvas')
        ).find((canvas) => canvas.getContext('webgl2') !== null)!
        const pixels = () => {
          const copy = new OffscreenCanvas(surface.width, surface.height)
          const context = copy.getContext('2d')!
          context.drawImage(surface, 0, 0)
          return {
            report: webgl.getFrameReport(),
            data: context.getImageData(0, 0, copy.width, copy.height).data
          }
        }
        const viewport = engine.getViewport()
        engine.setViewport({ ...viewport, zoom: viewport.zoom * factor })
        // Runs after the engine's own frame, before the browser clears the buffer.
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const zoomed = pixels()
        // An explicit render resolves every record again and uploads it.
        engine.render()
        const rebuilt = pixels()
        let ink = 0,
          differing = 0
        for (let index = 3; index < zoomed.data.length; index += 4) {
          if (rebuilt.data[index] > 0) ink++
          if (Math.abs(zoomed.data[index] - rebuilt.data[index]) > 32)
            differing++
        }
        return {
          zoomReused: zoomed.report.reusedBuffers,
          rebuildReused: rebuilt.report.reusedBuffers,
          ink,
          share: differing / ink
        }
      }, zoom)
    for (const zoom of [1.6, 0.4]) {
      const result = await compare(zoom)
      expect(result.zoomReused).toBe(true)
      expect(result.rebuildReused).toBe(false)
      expect(result.ink).toBeGreaterThan(5_000)
      expect(result.share).toBeLessThan(0.002)
    }
  })

  test('paints what a rebuild paints after hovering, selecting and dragging', async ({
    page
  }) => {
    const results = await page.evaluate(async () => {
      const { engine } = window.__graphoraRendererComparison!
      const surface = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('#graph canvas')
      ).find((canvas) => canvas.getContext('webgl2') !== null)!
      const pixels = () => {
        const copy = new OffscreenCanvas(surface.width, surface.height)
        const context = copy.getContext('2d')!
        context.drawImage(surface, 0, 0)
        return context.getImageData(0, 0, copy.width, copy.height).data
      }
      const count = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        let differing = 0
        for (let index = 0; index < a.length; index++)
          if (Math.abs(a[index] - b[index]) > 32) differing++
        return differing
      }
      const { nodes, edges } = engine.viewSnapshot()
      const steps: (() => void)[] = [
        () => engine.setInteractionState({ hoveredNodeId: nodes[3].id }),
        () => engine.setInteractionState({ hoveredEdgeId: edges[5].id }),
        () => engine.setInteractionState({ selectedNodeIds: [nodes[8].id] }),
        () =>
          engine.updateNodePosition(nodes[8].id, {
            x: (nodes[8].position?.x ?? 0) + 60,
            y: (nodes[8].position?.y ?? 0) + 40
          }),
        () => engine.setInteractionState({ selectedNodeIds: [] })
      ]
      const found: { changed: number; differing: number }[] = []
      engine.render()
      let before = pixels()
      for (const step of steps) {
        step()
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const updated = pixels()
        // An explicit render resolves every record again and uploads it.
        engine.render()
        found.push({
          changed: count(before, updated),
          differing: count(updated, pixels())
        })
        before = updated
      }
      return found
    })
    for (const { changed, differing } of results) {
      expect(changed).toBeGreaterThan(20)
      expect(differing).toBe(0)
    }
  })

  test('paints a very large graph in parts while the camera moves', async ({
    page
  }) => {
    const result = await page.evaluate(async () => {
      const { engine, renderer } = window.__graphoraRendererComparison!
      const surface = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('#graph canvas')
      ).find((canvas) => canvas.getContext('webgl2') !== null)!
      const gl = surface.getContext('webgl2')!
      const side = 150
      engine.loadGraph({
        nodes: Array.from({ length: side * side }, (_, index) => ({
          id: `n${index}`,
          position: {
            x: (index % side) * 40 + (index % 7) * 3,
            y: Math.floor(index / side) * 40
          }
        })),
        edges: Array.from({ length: side * side * 4 }, (_, index) => ({
          id: `e${index}`,
          source: `n${index % (side * side)}`,
          // Straight lines only: every pair of nodes has one edge.
          target: `n${(index + 1 + 37 * Math.floor(index / (side * side))) % (side * side)}`,
          attributes: {
            'graphora:style': { opacity: 0.2, arrow: { visible: false } }
          }
        }))
      } as never)
      const pixels = () => {
        const copy = new OffscreenCanvas(surface.width, surface.height)
        const context = copy.getContext('2d')!
        context.drawImage(surface, 0, 0)
        return context.getImageData(0, 0, copy.width, copy.height).data
      }
      const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        let sum = 0
        for (let index = 0; index < a.length; index++)
          sum += Math.abs(a[index] - b[index])
        return sum / a.length
      }
      let drawn = 0
      let total = 0
      const draw = gl.drawArraysInstanced.bind(gl)
      gl.drawArraysInstanced = (mode, first, count, instances) => {
        drawn += instances
        total += instances
        draw(mode, first, count, instances)
      }
      let last = new Uint8ClampedArray()
      const render = renderer.render.bind(renderer)
      let frames = 0
      renderer.render = (snapshot) => {
        drawn = 0
        render(snapshot)
        last = pixels()
        frames++
      }
      const start = {
        ...engine.getViewport(),
        center: { x: 3000, y: 3000 },
        zoom: 0.2
      }
      engine.setViewport(start)
      engine.render()
      const complete = drawn
      const parts: number[] = []
      for (let step = 1; step <= 40; step++) {
        engine.setViewport({
          ...start,
          center: { x: 3000 + step * 10, y: 3000 },
          zoom: 0.2 * 1.005 ** step
        })
        const before = frames
        while (frames === before)
          await new Promise((resolve) => requestAnimationFrame(resolve))
        parts.push(drawn)
      }
      const moving = last
      // At rest, the exact image is painted in as many frames as it needs.
      const settle = async () => {
        let before = -1
        while (total === 0 || before !== total) {
          before = total
          await new Promise((resolve) => setTimeout(resolve, 400))
        }
      }
      total = 0
      await settle()
      const rested = last
      const restedDraw = total
      total = 0
      engine.render()
      await settle()
      return {
        complete,
        largestPart: Math.max(...parts),
        restedDraw,
        moving: difference(moving, last),
        rested: difference(rested, last),
        // The scale of these numbers: a view that did not follow the camera.
        elsewhere: (() => {
          engine.setViewport(start)
          const now = last
          engine.render()
          return difference(now, last)
        })()
      }
    })
    expect(result.complete).toBeGreaterThan(100_000)
    expect(result.largestPart).toBeLessThan(result.complete / 4)
    expect(result.restedDraw).toBeGreaterThanOrEqual(result.complete)
    // A rebuild rounds coordinates around another origin.
    expect(result.rested).toBeLessThan(0.01)
    expect(result.elsewhere).toBeGreaterThan(5)
    expect(result.moving).toBeLessThan(result.elsewhere / 2)
  })

  test('hovers and drags in a very large graph without painting all of it', async ({
    page
  }) => {
    const result = await page.evaluate(async () => {
      const { engine, renderer } = window.__graphoraRendererComparison!
      const surface = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('#graph canvas')
      ).find((canvas) => canvas.getContext('webgl2') !== null)!
      const gl = surface.getContext('webgl2')!
      const side = 150
      const at = (index: number) => ({
        x: (index % side) * 40,
        y: Math.floor(index / side) * 40
      })
      engine.loadGraph({
        nodes: Array.from({ length: side * side }, (_, index) => ({
          id: `n${index}`,
          position: at(index)
        })),
        edges: Array.from({ length: side * side * 4 }, (_, index) => ({
          id: `e${index}`,
          source: `n${index % (side * side)}`,
          target: `n${(index + 1 + 37 * Math.floor(index / (side * side))) % (side * side)}`
        }))
      } as never)
      const pixels = () => {
        const copy = new OffscreenCanvas(surface.width, surface.height)
        const context = copy.getContext('2d')!
        context.drawImage(surface, 0, 0)
        return context.getImageData(0, 0, copy.width, copy.height).data
      }
      const differing = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
        let count = 0
        for (let index = 0; index < a.length; index += 4)
          if (
            Math.abs(a[index] - b[index]) > 32 ||
            Math.abs(a[index + 1] - b[index + 1]) > 32 ||
            Math.abs(a[index + 2] - b[index + 2]) > 32
          )
            count++
        return count
      }
      let drawn = 0
      const draw = gl.drawArraysInstanced.bind(gl)
      gl.drawArraysInstanced = (mode, first, count, instances) => {
        drawn += instances
        draw(mode, first, count, instances)
      }
      let last = new Uint8ClampedArray()
      let frames = 0
      const render = renderer.render.bind(renderer)
      renderer.render = (snapshot) => {
        drawn = 0
        render(snapshot)
        last = pixels()
        frames++
      }
      const node = 75 * side + 75
      engine.setViewport({
        ...engine.getViewport(),
        center: at(node),
        zoom: 1
      })
      engine.render()
      const complete = drawn
      const frame = async () => {
        const before = frames
        while (frames === before)
          await new Promise((resolve) => setTimeout(resolve, 5))
      }
      const drag = (step: number) =>
        engine.updateNodePosition(`n${node}`, {
          x: at(node).x + step * 9,
          y: at(node).y + step * 6
        })
      const steps: (() => void)[] = [
        () => engine.setInteractionState({ hoveredNodeId: `n${node + 2}` }),
        () => engine.setInteractionState({ hoveredNodeId: `n${node + 4}` }),
        () => engine.setInteractionState({ hoveredEdgeId: `e${node}` }),
        () => engine.setInteractionState({ hoveredNodeId: null }),
        () => engine.setInteractionState({ selectedNodeIds: [`n${node}`] }),
        () => drag(1),
        () => drag(2),
        () => drag(3),
        () => engine.setInteractionState({ selectedNodeIds: [] })
      ]
      const drawnPerStep: number[] = []
      const images: Uint8ClampedArray[] = [last]
      for (const step of steps) {
        step()
        await frame()
        drawnPerStep.push(drawn)
        images.push(last)
      }
      // Without further changes the complete scene follows on its own.
      await frame()
      const rested = last
      const restedDraw = drawn
      engine.render()
      const rebuilt = last
      return {
        complete,
        drawnPerStep,
        restedDraw,
        changed: images.slice(1).map((image, i) => differing(image, images[i])),
        backToStart: differing(images[4], images[0]),
        beforeRest: differing(images.at(-1)!, rebuilt),
        rested: differing(rested, rebuilt),
        dragged: differing(rebuilt, images[0])
      }
    })
    expect(result.complete).toBeGreaterThan(100_000)
    // Only the first step of the drag paints the scene without the node.
    expect(
      result.drawnPerStep.map((drawn) => drawn > result.complete / 100)
    ).toEqual([false, false, false, false, false, true, false, false, false])
    expect(result.changed.every((count) => count > 20)).toBe(true)
    expect(result.backToStart).toBe(0)
    expect(result.restedDraw).toBe(result.complete)
    expect(result.rested).toBe(0)
    expect(result.beforeRest).toBeLessThan(result.dragged / 4)
  })

  test('releases its WebGL contexts on unmount and destroy', async ({
    page
  }) => {
    const result = await page.evaluate(() => {
      const { engine, renderer } = window.__graphoraRendererComparison!
      const host = document.querySelector<HTMLElement>('#graph')!
      const context = () =>
        host
          .querySelector<HTMLCanvasElement>(
            'canvas[data-graphora-renderer-layer="webgl"]'
          )!
          .getContext('webgl2')!
      const first = context()
      if (!first.getExtension('WEBGL_lose_context')) return null
      engine.unmount()
      const emptyAfterUnmount = host.childElementCount === 0
      engine.mount(host)
      const second = context()
      const remounted = first !== second && !second.isContextLost()
      engine.destroy()
      renderer.destroy?.()
      return {
        emptyAfterUnmount,
        remounted,
        firstReleased: first.isContextLost(),
        secondReleased: second.isContextLost(),
        emptyAfterDestroy: host.childElementCount === 0
      }
    })
    test.skip(result === null, 'Explicit WebGL context release is unavailable.')
    expect(result).toEqual({
      emptyAfterUnmount: true,
      remounted: true,
      firstReleased: true,
      secondReleased: true,
      emptyAfterDestroy: true
    })
  })

  test('falls back to Canvas on context loss and returns after restore', async ({
    page
  }) => {
    const graph = page.locator('#graph')
    await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        'canvas[data-graphora-renderer-layer="webgl"]'
      )!
      const extension = canvas
        .getContext('webgl2')!
        .getExtension('WEBGL_lose_context')!
      ;(window as unknown as { __lose: WEBGL_lose_context }).__lose = extension
      extension.loseContext()
    })
    await expect(graph).toHaveAttribute('data-backend', 'canvas')
    await expect(graph).toHaveAttribute('data-fallback-reason', 'context-lost')
    await expect(
      page.locator('[data-graphora-renderer-layer="canvas-fallback"] canvas')
    ).toBeVisible()
    await page.evaluate(() =>
      (
        window as unknown as { __lose: WEBGL_lose_context }
      ).__lose.restoreContext()
    )
    await expect(graph).toHaveAttribute('data-backend', 'webgl')
    await expect(
      page.locator('canvas[data-graphora-renderer-layer="webgl"]')
    ).toBeVisible()
  })
})

test('uses Canvas when WebGL is unavailable or a frame needs dashed strokes', async ({
  page
}) => {
  await open(page, 'renderer=webgl&webgl=off')
  await expect(page.locator('#graph')).toHaveAttribute('data-backend', 'canvas')
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-fallback-reason',
    'webgl-unavailable'
  )
  await open(page, 'renderer=webgl&dash=1')
  const reason = await page
    .locator('#graph')
    .getAttribute('data-fallback-reason')
  expect(['edge-dash', 'webgl-unavailable']).toContain(reason)
  await expect(page.locator('#graph')).toHaveAttribute('data-backend', 'canvas')
})
