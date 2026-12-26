import { expect, test } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=group-membership-edit--move-one-service&viewMode=story'

test('move-one-service confirms, cancels and restores focus with the keyboard', async ({
  page
}) => {
  await page.goto(story)
  const move = page.getByRole('button', { name: 'Move Ledger worker' })
  const destination = page.getByRole('combobox', { name: 'Destination group' })
  const status = page.getByRole('status')
  const undo = page.getByRole('button', { name: 'Undo move' })
  const redo = page.getByRole('button', { name: 'Redo move' })
  const billing = page.locator('[data-group-id="billing"]')
  const reporting = page.locator('[data-group-id="reporting"]')
  const worker = page.locator('[data-service-id="ledger-worker"]')

  await expect(
    billing.locator('[data-service-id="ledger-worker"]')
  ).toBeVisible()
  await expect(page.locator('figcaption')).toHaveText(
    'Billing API → Ledger worker. Ledger worker is in Billing.'
  )
  await move.focus()
  await page.keyboard.press('Enter')
  await expect(destination).toBeFocused()
  await expect(destination.locator('option[value="audit"]')).toHaveJSProperty(
    'disabled',
    true
  )
  await page.keyboard.press('ArrowDown')
  await expect(destination).toHaveValue('reporting')
  await page.keyboard.press('ArrowDown')
  await expect(destination).toHaveValue('reporting')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Apply move' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(status).toHaveText('Move cancelled.')
  await expect(move).toBeFocused()
  await expect(undo).toBeDisabled()
  await expect(
    billing.locator('[data-service-id="ledger-worker"]')
  ).toBeVisible()

  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText(
    'Ledger worker moved from Billing to Reporting.'
  )
  await expect(
    reporting.locator('[data-service-id="ledger-worker"]')
  ).toBeVisible()
  await expect(worker).toHaveCount(1)
  await expect(move).toBeFocused()
  await expect(page.locator('figcaption')).toHaveText(
    'Billing API → Ledger worker. Ledger worker is in Reporting.'
  )

  await page.keyboard.press('Tab')
  await expect(undo).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Move undone. Ledger worker is in Billing.')
  await expect(move).toBeFocused()
  await expect(undo).toBeDisabled()
  await page.keyboard.press('Tab')
  await expect(redo).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Move redone. Ledger worker is in Reporting.')
  await expect(
    reporting.locator('[data-service-id="ledger-worker"]')
  ).toBeVisible()
  await expect(move).toBeFocused()
})

test.describe('touch layout', () => {
  test.use({
    viewport: { width: 375, height: 780 },
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox'),
    hasTouch: true
  })

  test('move-one-service wraps the controls and supports touch confirmation', async ({
    page
  }) => {
    await page.goto(story)
    const move = page.getByRole('button', { name: 'Move Ledger worker' })
    await move.tap()
    const destination = page.getByRole('combobox', {
      name: 'Destination group'
    })
    await destination.selectOption('reporting')
    await page.getByRole('button', { name: 'Apply move' }).tap()
    await expect(page.getByRole('status')).toHaveText(
      'Ledger worker moved from Billing to Reporting.'
    )
    const layout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth
    }))
    expect(layout.width).toBe(375)
    expect(layout.scroll).toBe(layout.width)
  })
})
