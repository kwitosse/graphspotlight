import { expect, test, type Page } from '@playwright/test'
import { settledPixels } from '../e2e/support/canvas'

const open = (page: Page, story: string) =>
  page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

test('DIAGTIP moves', async ({ page }) => {
  await open(page, 'move-without-dragging')
  const graph = page.getByRole('group', { name: 'Floor plan' })
  const canvas = graph.locator('canvas').first()
  const move = button(page, 'Move the selected rooms')
  await expect(move).not.toHaveAttribute('aria-disabled')
  await expect(
    graph.getByRole('option', { name: 'Workshop', exact: true })
  ).toHaveAttribute('aria-description', 'Part of Back rooms')
  await move.click()
  await expect(move).toHaveAttribute('aria-pressed', 'true')
  await expect(canvas).toHaveCSS('cursor', 'crosshair')
  const status = graph.getByRole('status')
  await expect(status).toHaveText(/^Click the new place/)

  // The kitchen is where the click was, so its tooltip appears there.
  const { width, height } = (await canvas.boundingBox())!
  const place = { x: width - 60, y: height / 3 }
  await canvas.click({ position: place })
  await expect(move).toHaveAttribute('aria-pressed', 'false')
  await expect(canvas).toHaveCSS('cursor', 'auto')
  await canvas.hover({ position: { x: width / 2, y: height - 10 } })
  await canvas.hover({ position: place })
  const tooltip = graph.getByRole('tooltip')
  await expect(tooltip).toHaveText('12 m²')
  await expect(graph.getByRole('option', { selected: true })).toHaveText(
    'Kitchen'
  )

  // The pointer can rest on the tooltip, and leaving it closes it. It must
  // arrive within 300 ms, so take few steps for a slow browser.
  const box = (await tooltip.boundingBox())!
  await page.evaluate(() => {
    const g = document.querySelector('[aria-label="Floor plan"]')!
    const log = (...a: unknown[]) =>
      console.log('DIAG', Math.round(performance.now()), ...a)
    for (const t of [
      'pointerover',
      'pointerout',
      'pointerleave',
      'pointermove',
      'pointercancel',
      'pointerdown',
      'keydown',
      'focusin',
      'scroll',
      'wheel'
    ])
      document.addEventListener(
        t,
        (e) =>
          log(
            t,
            (e.target as Element)?.className || (e.target as Element)?.tagName,
            (e as PointerEvent).clientX,
            (e as PointerEvent).clientY
          ),
        true
      )
    new MutationObserver((m) => {
      for (const x of m)
        for (const n of x.removedNodes)
          if ((n as Element).getAttribute?.('role') === 'tooltip') log('REMOVE')
    }).observe(g, { childList: true, subtree: true })
    const f = () => {
      log('frame')
      requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
    log(
      'box',
      JSON.stringify(g.querySelector('[role=tooltip]')!.getBoundingClientRect())
    )
  })
  page.on(
    'console',
    (m) => m.text().startsWith('DIAG') && console.log(m.text())
  )
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 3
  })
  await page.waitForTimeout(600)
  await expect(tooltip).toHaveText('12 m²')
  await canvas.hover({ position: { x: width / 2, y: height - 10 } })
  await expect(tooltip).toHaveCount(0)

  await move.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowLeft')
  await expect(status).toHaveText(/^Moved to -\d+, 0 from the start$/)
  await page.keyboard.press('Escape')
  await expect(move).toHaveAttribute('aria-pressed', 'false')
  await expect(move).toBeFocused()
})
