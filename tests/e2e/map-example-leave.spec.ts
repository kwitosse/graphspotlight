import { expect, test } from '@playwright/test'
import { stubOpenFreeMap } from '../../examples/geo-maplibre/tests/openfreemap-stub.js'

test('the React map example closes cleanly while it is still starting', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await stubOpenFreeMap(page)
  // Sends `pagehide` a few tasks after the example starts to listen for it.
  await page.addInitScript(() => {
    const listen = window.addEventListener.bind(window)
    const step = Number(new URLSearchParams(location.search).get('step'))
    window.addEventListener = (...args: Parameters<typeof listen>) => {
      listen(...args)
      if (args[0] !== 'pagehide') return
      const { port1, port2 } = new MessageChannel()
      let left = step
      port1.onmessage = () => {
        if (left-- > 0) return port2.postMessage(null)
        window.dispatchEvent(new Event('pagehide'))
        document.documentElement.dataset.left = ''
      }
      port2.postMessage(null)
    }
  })
  for (let step = 0; step < 6; step++) {
    await page.goto(`/geo-maplibre/react/?step=${step}`)
    await expect(page.locator('html')).toHaveAttribute('data-left', '')
    // The map would draw its next frame now.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    )
  }
  expect(errors).toEqual([])
})
