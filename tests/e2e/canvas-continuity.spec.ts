import { expect, test } from '@playwright/test'

test('the Canvas stays painted from its first picture on, also while the page is resized', async ({
  page
}) => {
  await page.setViewportSize({ width: 900, height: 844 })
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { __canvasStates: seen })
    const inspect = () => {
      const canvas = document.querySelector<HTMLCanvasElement>('#graph canvas')
      if (!canvas) return
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height)
      const state = data.some((value, index) => index % 4 === 3 && value > 0)
        ? 'painted'
        : 'blank'
      if (seen.at(-1) !== state) seen.push(state)
    }
    // A task after the frame sees what the browser is about to show.
    const channel = new MessageChannel()
    channel.port1.onmessage = inspect
    const next = () => {
      channel.port2.postMessage(null)
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  })
  await page.goto('/vanilla/csv-import/')
  const states = () =>
    page.evaluate(
      () => (window as unknown as { __canvasStates: string[] }).__canvasStates
    )
  await expect.poll(async () => (await states()).at(-1)).toBe('painted')
  for (const width of [820, 640, 500, 390, 700])
    await page.setViewportSize({ width, height: 844 })
  await page.getByRole('button', { name: 'Import graph' }).click()
  await expect(page.locator('#status')).toContainText('Imported 3 nodes')
  await page.waitForTimeout(300)
  // It may start empty, but must not become empty again.
  expect(
    (await states()).filter((state, index) => index > 0 && state === 'blank')
  ).toEqual([])
})
