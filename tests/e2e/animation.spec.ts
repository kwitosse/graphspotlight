import { expect, test } from '@playwright/test'

test('repeating the same layout action preserves the in-flight frame and commits once', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  const animate = page.getByRole('button', {
    name: 'Animate visible layout',
    exact: true
  })
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const version = Number(await graph.getAttribute('data-source-version'))
  const canvas = graph.locator('canvas')
  const initial = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )

  await animate.scrollIntoViewIfNeeded()
  const bounds = await animate.boundingBox()
  expect(bounds).not.toBeNull()
  const time = new Date('2026-11-23T00:00:00Z')
  await page.clock.install({ time })
  await page.clock.pauseAt(new Date(time.getTime() + 1000))
  const click = () =>
    page.mouse.click(
      bounds!.x + bounds!.width / 2,
      bounds!.y + bounds!.height / 2
    )
  await click()
  await page.clock.runFor(250)
  await expect(graph).not.toHaveAttribute('data-layout-animation', 'complete')
  expect(
    await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  ).not.toBe(initial)

  await animate.evaluate((button) => {
    const graph = document.querySelector<HTMLElement>('#graph')!
    const canvas = graph.querySelector('canvas')!
    // Capture on either side of the app's existing click handler in one event.
    let before = ''
    button.addEventListener(
      'click',
      () => {
        before = canvas.toDataURL()
      },
      { capture: true, once: true }
    )
    button.addEventListener(
      'click',
      (event) => {
        graph.dataset.repeatPaint =
          event.isTrusted && before === canvas.toDataURL() ? 'same' : 'changed'
      },
      { once: true }
    )
  })
  await click()
  await expect(graph).toHaveAttribute('data-repeat-paint', 'same')
  await expect(graph).toHaveAttribute('data-source-version', String(version))
  await page.clock.runFor(800)
  await expect(graph).toHaveAttribute('data-layout-animation', 'complete')
  await expect(graph).toHaveAttribute(
    'data-source-version',
    String(version + 1)
  )

  await page.clock.resume()
  await page.getByRole('button', { name: 'Frontend only', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await animate.click()
  await expect(graph).toHaveAttribute(
    'data-source-version',
    String(version + 2)
  )
})

test('picking follows the actual painted node during an intermediate layout frame', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const result = await graph.evaluate(async (element) => {
    const graph = element as HTMLElement
    const canvas = graph.querySelector('canvas')!
    const center = () => {
      const pixels = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height).data
      let x = 0,
        y = 0,
        count = 0
      for (let row = 0; row < canvas.height; row++)
        for (let column = 0; column < canvas.width; column++) {
          const i = (row * canvas.width + column) * 4
          if (
            pixels[i] === 14 &&
            pixels[i + 1] === 165 &&
            pixels[i + 2] === 233 &&
            pixels[i + 3] === 255
          ) {
            x += column
            y += row
            count++
          }
        }
      if (!count) throw new Error('No painted Web node pixels found.')
      const rect = canvas.getBoundingClientRect()
      return {
        x: rect.left + ((x / count) * rect.width) / canvas.width,
        y: rect.top + ((y / count) * rect.height) / canvas.height
      }
    }
    const initial = center()
    const button = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'Animate visible layout'
    )!
    button.click()
    await new Promise((resolve) => setTimeout(resolve, 150))
    const middle = center()
    const completed = graph.dataset.layoutAnimation
    graph.dispatchEvent(
      new MouseEvent('click', {
        clientX: middle.x,
        clientY: middle.y,
        bubbles: true
      })
    )
    return { initial, middle, completed, picked: graph.dataset.pickedNode }
  })
  expect(result.completed).toBeUndefined()
  expect(result.middle).not.toEqual(result.initial)
  expect(result.picked).toBe('web')
  await expect(graph).toHaveAttribute('data-layout-animation', 'complete')
})

test('animated layout commits once and camera focus redraws without source changes', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph'),
    canvas = graph.locator('canvas')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const sourceVersion = Number(await graph.getAttribute('data-source-version'))
  const before = await canvas.evaluate((node) =>
    (node as HTMLCanvasElement).toDataURL()
  )
  await page
    .getByRole('button', { name: 'Animate visible layout', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-layout-animation', 'complete')
  await expect(graph).toHaveAttribute(
    'data-source-version',
    String(sourceVersion + 1)
  )
  await expect
    .poll(() =>
      canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(before)
  const layoutPixels = await canvas.evaluate((node) =>
    (node as HTMLCanvasElement).toDataURL()
  )
  await page
    .getByRole('button', { name: 'Animate camera focus', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-camera-animation', 'complete')
  await expect(graph).toHaveAttribute(
    'data-source-version',
    String(sourceVersion + 1)
  )
  await expect
    .poll(() =>
      canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
    )
    .not.toBe(layoutPixels)
  expect(errors).toEqual([])
})

test('Reduced Motion completes layout and camera actions before the next animation frame', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const beforeVersion = Number(await graph.getAttribute('data-source-version'))
  const beforePositions = await graph.getAttribute('data-node-positions')
  const layout = await page
    .getByRole('button', { name: 'Animate visible layout', exact: true })
    .evaluate(async (button: HTMLButtonElement) => {
      const graph = button.ownerDocument.querySelector<HTMLElement>('#graph')!
      button.click()
      // Let the completed handle's promise update the demo in the same turn.
      await Promise.resolve()
      return {
        complete: graph.dataset.layoutAnimation,
        version: graph.dataset.sourceVersion,
        positions: graph.dataset.nodePositions
      }
    })
  expect(layout.complete).toBe('complete')
  expect(layout.version).toBe(String(beforeVersion + 1))
  expect(layout.positions).not.toBe(beforePositions)
  const camera = await page
    .getByRole('button', { name: 'Animate camera focus', exact: true })
    .evaluate(async (button: HTMLButtonElement) => {
      const graph = button.ownerDocument.querySelector<HTMLElement>('#graph')!
      button.click()
      await Promise.resolve()
      return {
        complete: graph.dataset.cameraAnimation,
        version: graph.dataset.sourceVersion,
        zoom: Number(graph.dataset.viewportZoom)
      }
    })
  expect(camera.complete).toBe('complete')
  expect(camera.version).toBe(layout.version)
  expect(camera.zoom).toBe(1.8)
})
