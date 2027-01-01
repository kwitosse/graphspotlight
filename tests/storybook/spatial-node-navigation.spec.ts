import { expect, test, type Page } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

const open = (page: Page) =>
  page.goto(
    '/storybook/iframe.html?id=spatial-node-navigation--explore-by-position&viewMode=story'
  )

test('explore-by-position focuses named visible nodes independently of selection and releases the keyboard', async ({
  page
}) => {
  await open(page)
  const start = page.getByRole('button', { name: 'Spatial navigation' })
  const graph = page.getByRole('region', { name: 'Service graph' })
  const companion = page.getByRole('region', { name: 'Graph items' })
  const status = companion.getByRole('status')
  const search = companion.getByRole('searchbox')
  await expect(start).toHaveAttribute('aria-pressed', 'false')
  await expect(graph).toHaveAttribute('tabindex', '-1')
  await start.focus()
  await page.keyboard.press('Enter')
  await expect(graph).toBeFocused()
  await expect(status).toContainText('Focused Hub.')
  const painted = () =>
    graph.locator('canvas').evaluate((canvas) => canvas.toDataURL())
  const hubPaint = await pictureSettled(graph.locator('canvas'))
  for (const [key, label] of [
    ['ArrowUp', 'Index'],
    ['ArrowDown', 'Hub'],
    ['ArrowLeft', 'Intake'],
    ['ArrowRight', 'Hub'],
    ['ArrowDown', 'Ledger'],
    ['ArrowUp', 'Hub'],
    ['ArrowRight', 'Cache']
  ] as const) {
    await page.keyboard.press(key)
    await expect(status).toContainText(`Focused ${label}.`)
  }
  await expect.poll(painted).not.toBe(hubPaint)
  await graph.press('ArrowLeft')
  await expect(status).toContainText('Focused Hub.')
  await expect.poll(painted).toBe(hubPaint)
  await graph.press('ArrowRight')
  const cache = companion.getByRole('checkbox', { name: 'Select node Cache' })
  await expect(cache).not.toBeChecked()
  await page.keyboard.press('Space')
  await expect(cache).toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('No node right of Cache.')).toBeVisible()
  await expect(status).toContainText('Focused Cache.')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('checkbox', { name: 'Hide Cache' })).toBeFocused()
  await search.fill('Cache')
  await search.press('Home')
  await search.press('ArrowRight')
  await expect(search).toBeFocused()
  expect(
    await search.evaluate((input) => (input as HTMLInputElement).selectionStart)
  ).toBe(1)
  await expect(cache).toBeChecked()
  await search.fill('')
  await graph.focus()
  await graph.press('Escape')
  await expect(start).toBeFocused()
  await expect(graph).toHaveAttribute('tabindex', '-1')
  await expect(cache).toBeChecked()
})

test('restores missing focus, excludes filtered nodes, uses moved positions and resets', async ({
  page
}) => {
  await open(page)
  const start = page.getByRole('button', { name: 'Spatial navigation' })
  const graph = page.getByRole('region', { name: 'Service graph' })
  const status = page
    .getByRole('region', { name: 'Graph items' })
    .getByRole('status')
  const filter = page.getByRole('checkbox', { name: 'Hide Cache' })
  await start.press('Space')
  await graph.press('ArrowRight')
  await expect(status).toContainText('Focused Cache.')
  await filter.press('Space')
  await graph.focus()
  await graph.press('ArrowRight')
  await expect(status).toContainText('Focused Hub.')
  await graph.press('ArrowRight')
  await expect(status).toContainText('Focused Queue.')
  await graph.press('ArrowLeft')
  await expect(status).toContainText('Focused Hub.')
  await page
    .getByRole('button', { name: 'Move Hub to the right of Cache' })
    .press('Enter')
  await graph.focus()
  await graph.press('ArrowLeft')
  await expect(status).toContainText('Focused Queue.')
  await page.getByRole('button', { name: 'Reset example' }).press('Enter')
  await expect(start).toHaveAttribute('aria-pressed', 'false')
  await expect(filter).not.toBeChecked()
  await start.press('Enter')
  await graph.press('ArrowRight')
  await expect(status).toContainText('Focused Cache.')
})

test('only the focused surface owns unmodified arrows and offscreen centers cannot receive focus', async ({
  page
}) => {
  await open(page)
  const graph = page.getByRole('region', { name: 'Service graph' })
  const start = page.getByRole('button', { name: 'Spatial navigation' })
  const status = page
    .getByRole('region', { name: 'Graph items' })
    .getByRole('status')
  await start.press('Enter')
  await expect(status).toContainText('Focused Hub.')
  await graph.press('Shift+ArrowRight')
  await expect(status).toContainText('Focused Hub.')
  // Form controls embedded by the host retain native caret navigation, too.
  await graph.evaluate((surface) => {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Node note')
    input.value = 'abc'
    surface.append(input)
  })
  const note = graph.getByRole('textbox', { name: 'Node note' })
  await note.focus()
  await note.press('Home')
  await note.press('ArrowRight')
  expect(
    await note.evaluate((el) => (el as HTMLInputElement).selectionStart)
  ).toBe(1)
  await expect(status).toContainText('Focused Hub.')
  await note.evaluate((el) => el.remove())
  await graph.focus()
  // Too narrow for the padding of the fit, so the camera stays as it is.
  await graph.evaluate((surface) => {
    surface.style.width = '60px'
  })
  await expect
    .poll(() => graph.evaluate((el) => el.clientWidth))
    .toBeLessThan(61)
  await graph.press('ArrowRight')
  await expect(page.getByText('No node right of Hub.')).toBeVisible()
  await expect(status).toContainText('Focused Hub.')
  await graph.evaluate((surface) => {
    surface.style.width = ''
  })
  await page.setViewportSize({ width: 280, height: 755 })
  await expect
    .poll(() => graph.evaluate((el) => el.clientWidth))
    .toBeGreaterThan(200)
  // The whole graph is in view again, also in a narrow window.
  await graph.press('ArrowRight')
  await expect(status).toContainText('Focused Cache.')
})
