import { expect, test } from '@playwright/test'

const longId = `node-${'identifier'.repeat(18)}-<img src=x>`
const longLabel = `zzzz node ${'complete label '.repeat(14)}<script>unsafe()</script>`
const edgeLabel = `zzzz edge ${'full connection label '.repeat(8)}`
const source = JSON.stringify({
  nodes: Array.from({ length: 28 }, (_, index) => ({
    id: index === 27 ? longId : `n${index}`,
    label: index === 27 ? longLabel : `Node ${String(index).padStart(2, '0')}`
  })),
  edges: [{ id: 'edge-last', source: 'n0', target: longId, label: edgeLabel }]
})

test('current imported text survives draft preview and rejection, with complete paginated node and edge actions', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/csv-import/')
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  await page.getByLabel('Separator', { exact: true }).selectOption('json')
  await page.getByLabel('Graph JSON', { exact: true }).fill(source)
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 28 nodes and 1 edge.'
  )
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  await expect(table).toHaveCount(1)
  await expect(
    table.getByRole('checkbox', { name: 'Analysis results only' })
  ).toHaveCount(0)
  await expect(table).not.toContainText('run an analysis first')
  await expect(table.locator('tbody tr')).toHaveCount(25)
  await expect(table.getByRole('status')).toContainText('1–25 of 29 rows')
  await table.getByRole('button', { name: 'Next rows' }).focus()
  await page.keyboard.press('Enter')
  await expect(table.getByRole('status')).toContainText('26–29 of 29 rows')
  await expect(
    table.getByRole('button', { name: 'Previous rows' })
  ).toBeFocused()
  const node = table.getByRole('row').filter({
    has: page.getByRole('button', {
      name: `Focus node ${longId}`,
      exact: true
    })
  })
  await expect(node.getByRole('cell').nth(0)).toHaveText('node')
  await expect(node.getByRole('cell').nth(1)).toHaveText(longId)
  await expect(node.getByRole('cell').nth(2)).toHaveText(longLabel)
  const edge = table.getByRole('row').filter({
    has: page.getByRole('button', {
      name: 'Focus edge edge-last',
      exact: true
    })
  })
  await expect(edge.getByRole('cell').nth(0)).toHaveText('edge')
  await expect(edge.getByRole('cell').nth(2)).toHaveText(edgeLabel)
  await expect(edge.getByRole('cell').nth(3)).toHaveText('n0')
  await expect(edge.getByRole('cell').nth(4)).toHaveText(longId)
  await expect(node.getByRole('cell').nth(3)).toHaveText('—')
  await expect(table.locator('img, script')).toHaveCount(0)

  const search = table.getByRole('searchbox', {
    name: 'Search nodes and edges'
  })
  await search.focus()
  await page.keyboard.type('zzzz node')
  // Source search includes edge endpoints as well as IDs and labels.
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(
    table.getByRole('button', { name: 'Focus edge edge-last', exact: true })
  ).toBeVisible()
  await search.fill('complete label')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  const focus = table.getByRole('button', {
    name: `Focus node ${longId}`,
    exact: true
  })
  await focus.focus()
  await page.keyboard.press('Enter')
  await expect(focus).toBeFocused()
  await expect(focus).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(
    table.getByRole('button', { name: `Select node ${longId}`, exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await search.fill('zzzz edge')
  await table
    .getByRole('button', { name: 'Focus edge edge-last', exact: true })
    .press('Enter')
  await table
    .getByRole('button', { name: 'Select edge edge-last', exact: true })
    .press('Space')
  await expect(
    table.getByRole('button', { name: 'Focus edge edge-last', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    table.getByRole('button', { name: 'Select edge edge-last', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await search.clear()

  await page
    .getByLabel('Graph JSON', { exact: true })
    .fill('{"nodes":[{"id":"pending","label":"Pending draft only"}]}')
  await page.getByRole('button', { name: 'Read columns', exact: true }).click()
  await expect(page.locator('#preview-result')).toContainText(
    'Pending draft only'
  )
  await expect(table.getByRole('status')).toContainText('of 29 rows')
  await expect(table).not.toContainText('Pending draft only')
  await page
    .getByLabel('Graph JSON', { exact: true })
    .fill('{"nodes":[{"id":"duplicate"},{"id":"duplicate"}]}')
  await expect(page.locator('#preview-result')).toBeHidden()
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toContainText('Current graph retained')
  await expect(table.getByRole('status')).toContainText('of 29 rows')
  await expect(table).not.toContainText('duplicate')
  await search.fill('zzzz node')
  await table
    .getByRole('button', { name: 'Show search matches on graph' })
    .press('Enter')
  await search.clear()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(
    table.getByRole('button', { name: 'Clear table filter' })
  ).toBeDisabled()
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  await expect(table.locator('tbody tr')).toHaveCount(5)
  await expect(
    table.getByRole('button', { name: 'Focus node api', exact: true })
  ).toBeEnabled()
  await expect(table).not.toContainText(longId)
  await expect(table).toHaveCount(1)
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
  )
  await expect(table).toHaveCount(1)
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
  )
  await expect(table).toHaveCount(1)
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  )
  await expect(table).toHaveCount(0)
  expect(errors).toEqual([])
})

for (const width of [320, 390]) {
  for (const appearance of ['light', 'dark']) {
    test(`current graph table keeps long text and keyboard focus local at ${width}px in ${appearance}`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/vanilla/csv-import/')
      await expect(page.locator('#status')).toHaveText(
        'Imported 3 nodes and 2 edges.'
      )
      await page
        .getByLabel('Appearance', { exact: true })
        .selectOption(appearance)
      await page.getByLabel('Separator', { exact: true }).selectOption('json')
      await page.getByLabel('Graph JSON', { exact: true }).fill(source)
      await page
        .getByRole('button', { name: 'Import graph', exact: true })
        .click()
      await expect(page.locator('#status')).toHaveText(
        'Imported 28 nodes and 1 edge.'
      )
      const table = page.getByRole('region', {
        name: 'Graph and table',
        exact: true
      })
      await table.getByRole('searchbox').fill('zzzz node')
      const focus = table.getByRole('button', {
        name: `Focus node ${longId}`,
        exact: true
      })
      await focus.focus()
      await page.keyboard.press('Enter')
      await expect(focus).toBeFocused()
      await expect(focus).toHaveAttribute('aria-pressed', 'true')
      await expect(
        table.getByRole('cell', { name: longLabel, exact: true })
      ).toHaveText(longLabel)
      const metrics = await focus.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          outline: style.outlineStyle,
          outlineWidth: style.outlineWidth,
          outlineColor: style.outlineColor,
          documentWidth: document.documentElement.scrollWidth,
          localScroll: element
            .closest('section')!
            .querySelector('.table-scroll')!.scrollWidth
        }
      })
      expect(metrics.outline).toBe('solid')
      expect(metrics.outlineWidth).toBe('3px')
      expect(metrics.outlineColor).toBe(
        appearance === 'dark' ? 'rgb(155, 178, 255)' : 'rgb(50, 79, 229)'
      )
      // The page above the table grows with the selection. The button must end
      // up in view, and a failure shows where it is.
      await expect
        .poll(() =>
          focus.evaluate((element) => {
            const { left, right, top, bottom } = element.getBoundingClientRect()
            return left >= 0 &&
              right <= innerWidth &&
              top >= 0 &&
              bottom <= innerHeight
              ? 'visible'
              : { left, right, top, bottom, scrollY }
          })
        )
        .toBe('visible')
      expect(metrics.documentWidth).toBeLessThanOrEqual(width)
      expect(metrics.localScroll).toBeGreaterThan(width)
    })
  }
}
