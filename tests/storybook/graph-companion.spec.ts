import { expect, test, type Locator, type Page } from '@playwright/test'

function openStory(page: Page, story: string) {
  return page.goto(
    `/storybook/iframe.html?id=graph-companion--${story}&viewMode=story`
  )
}

function clickWithoutMovingFocus(button: Locator) {
  return button.evaluate((element: HTMLButtonElement) => element.click())
}

test('distinguish-connections keeps visible and accessible names tied to each edge ID', async ({
  page
}) => {
  await openStory(page, 'distinguish-connections')
  const region = page.getByRole('region', { name: 'Graph items' })
  const status = region.getByRole('status')
  const search = region.getByRole('searchbox')
  const labels = [
    'Supplies, from A to B [edge ID ab-primary]',
    'Supplies, from A to B, edge ID ab-secondary',
    'Supplies, from A to C [edge ID ac]',
    'Supplies, from B to A',
    'Supplies, from A to B, edge ID ab-primary [edge ID extended-target]',
    'Supplies, from A to C'
  ]
  const focus = (label: string) =>
    region.getByRole('button', { name: `Focus edge ${label}`, exact: true })
  const select = (label: string) =>
    region.getByRole('checkbox', { name: `Select edge ${label}`, exact: true })
  for (const label of labels) {
    await expect(focus(label)).toHaveText(label)
    await expect(select(label)).toHaveCount(1)
  }
  await expect(focus('Reports to')).toHaveText('Reports to')
  const primary = focus(labels[0]!)
  const second = focus(labels[1]!)
  const check = select(labels[1]!)
  await search.fill('Supplies')
  await page.keyboard.press('Tab')
  await expect(primary).toBeFocused()
  await expect(status).toContainText(`Focused ${labels[0]}.`)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(second).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toContainText('edge ID ab-secondary')
  await expect(
    region.locator('[data-graphora-item="edge:ab-secondary"]')
  ).toHaveAttribute('data-focused', 'true')
  await page.keyboard.press('Tab')
  await expect(check).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.locator('[data-selected-edges]')).toHaveText('ab-secondary')

  await clickWithoutMovingFocus(
    page.getByRole('button', { name: 'Reverse item order' })
  )
  await expect(check).toBeFocused()
  await expect(check).toBeChecked()
  await expect(
    region.getByRole('list', { name: 'Edges' }).getByRole('listitem').first()
  ).toHaveAttribute('data-graphora-item', 'edge:literal-ac')
  await clickWithoutMovingFocus(
    page.getByRole('button', { name: 'Hide second parallel edge' })
  )
  await expect(search).toBeFocused()
  await expect(second).toBeDisabled()
  await expect(check).toBeChecked()
  await search.fill('ab-secondary')
  await expect(region.getByRole('listitem')).toHaveCount(1)
  await expect(second).toBeDisabled()
  await page.getByRole('button', { name: 'Hide second parallel edge' }).click()
  await expect(second).toBeEnabled()
  await expect(page.locator('[data-selected-edges]')).toHaveText('ab-secondary')
})

test('page-results bounds the row and Tab count and leaves the full list available by default', async ({
  page
}) => {
  await openStory(page, 'page-results')
  const region = page.getByRole('region', { name: 'Graph items' })
  const rows = region.getByRole('listitem')
  const search = region.getByRole('searchbox')
  const next = region.getByRole('button', { name: 'Next page' })
  const outside = page.getByRole('button', { name: 'Clear search' })
  const toggle = page.getByRole('checkbox', { name: 'Show 25 per page' })
  await expect(rows).toHaveCount(25)
  await expect(rows.locator('button, input')).toHaveCount(50)
  await expect(region.getByRole('status')).toContainText('1–25 of 1999 matches')
  await search.focus()
  await page.keyboard.press('Tab')
  await expect(next).toBeFocused()
  for (let index = 0; index < 50; index++) {
    await page.keyboard.press('Tab')
    await expect(rows.locator('button, input').nth(index)).toBeFocused()
  }
  await page.keyboard.press('Tab')
  await expect(outside).toBeFocused()
  await toggle.uncheck()
  await expect(rows).toHaveCount(1999)
  await expect(rows.locator('button, input')).toHaveCount(3998)
  await expect(next).toHaveCount(0)
  await toggle.check()
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: 'Recreate the list' }).click()
    await expect(region).toHaveCount(1)
    await expect(rows).toHaveCount(25)
  }
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(region.getByRole('status')).toContainText(
    '26–50 of 1999 matches'
  )
})

test('page-results reaches the last exact edge and reconciles focus and shrinking results', async ({
  page
}) => {
  await openStory(page, 'page-results')
  const region = page.getByRole('region', { name: 'Graph items' })
  const status = region.getByRole('status')
  const rows = region.getByRole('listitem')
  const search = region.getByRole('searchbox')
  const previous = region.getByRole('button', { name: 'Previous page' })
  const next = region.getByRole('button', { name: 'Next page' })
  const last = region.getByRole('checkbox', {
    name: 'Select edge Link 999',
    exact: true
  })
  const remove = page.getByRole('button', { name: 'Remove last 24 links' })
  const clear = page.getByRole('button', { name: 'Clear search' })
  const selected = page.locator('[data-selected-edges]')

  await search.fill('link-999')
  await expect(status).toContainText('1–1 of 1 matches')
  await expect(last).toHaveCount(1)
  await expect(previous).toBeDisabled()
  await expect(next).toBeDisabled()
  await search.fill('')
  await next.focus()
  for (let index = 0; index < 79; index++) await page.keyboard.press('Enter')
  await expect(status).toContainText('1976–1999 of 1999 matches')
  await expect(rows).toHaveCount(24)
  await expect(next).toBeDisabled()
  await expect(previous).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(search).toBeFocused()
  await clear.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()
  await page.keyboard.press('Space')
  await expect(selected).toHaveText('link-999')
  await previous.focus()
  await page.keyboard.press('Enter')
  await expect(last).toHaveCount(0)
  await expect(selected).toHaveText('link-999')
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(last).toBeChecked()

  await last.focus()
  await search.evaluate((input: HTMLInputElement) => {
    input.value = 'unmatched fixture text'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(search).toBeFocused()
  await expect(status).toContainText('0–0 of 0 matches')
  await expect(rows).toHaveCount(0)
  await expect(previous).toBeDisabled()
  await expect(next).toBeDisabled()
  await expect(selected).toHaveText('link-999')

  await search.fill('link-9')
  await next.focus()
  for (let index = 0; index < 4; index++) await page.keyboard.press('Enter')
  await expect(status).toContainText('101–111 of 111 matches')
  await last.focus()
  await clickWithoutMovingFocus(remove)
  await expect(search).toBeFocused()
  await expect(status).toContainText('76–87 of 87 matches')
  await expect(rows).toHaveCount(12)
  await expect(next).toBeDisabled()
  await expect(selected).toHaveText('None')
  await remove.focus()
  await clickWithoutMovingFocus(clear)
  await expect(remove).toBeFocused()
  await expect(status).toContainText('1–25 of 1975 matches')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('1–25 of 1951 matches')
  await search.fill('link-975')
  await expect(rows).toHaveCount(0)
  await search.fill('link-951')
  await expect(
    region.getByRole('button', { name: 'Focus edge Link 951' })
  ).toHaveCount(1)
})

test('chooses one item by name or team with the keyboard', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=graph-companion--choose-one-item&viewMode=story'
  )
  const selected = page.getByLabel('Selected service')
  const search = page.getByRole('searchbox', { name: 'Find a service or team' })
  await expect(page.getByRole('radio')).toHaveCount(3)
  await expect(page.getByRole('heading', { name: 'Edges' })).toBeHidden()

  await search.fill('shop')
  await expect(page.getByRole('radio')).toHaveCount(1)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(selected).toHaveText('orders')

  await search.fill('')
  await page.getByText('Payments', { exact: true }).click()
  await expect(selected).toHaveText('payments')
  await expect(
    page.getByRole('radio', { name: 'Select node Orders' })
  ).not.toBeChecked()
})

test('selects with the first click when the status wraps', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=graph-companion--choose-one-item&viewMode=story'
  )
  const region = page.getByRole('region', { name: 'Services' })
  const status = region.getByRole('status')
  // The status fits on its lines only until the focused name is added.
  await region.evaluate((element) => {
    const status = element.querySelector<HTMLElement>('[role=status]')!
    const range = document.createRange()
    range.selectNodeContents(status)
    status.style.width = `${Math.ceil(range.getBoundingClientRect().width) + 2}px`
  })
  const height = (await status.boundingBox())!.height
  // Only a press on the button itself focuses it before the release.
  await region.getByRole('radio', { name: 'Select node Orders' }).click()
  expect((await status.boundingBox())!.height).toBeGreaterThan(height)
  await expect(page.getByLabel('Selected service')).toHaveText('orders')
})
