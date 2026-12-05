import { expect, test } from '@playwright/test'

test('enlarged cards scroll by keyboard while the overview fits the phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/vanilla/subtree-packing/')
  const packing = page.getByLabel('Tree packing')
  const enlarge = page.getByRole('checkbox', { name: 'Enlarge cards' })
  const tree = page.getByRole('region', { name: 'Service tree' })
  const scroll = () => tree.evaluate((element) => element.scrollLeft)
  const overflow = () =>
    tree.evaluate((element) => element.scrollWidth - element.clientWidth)

  await expect(packing).toBeEnabled()
  await expect.poll(overflow).toBe(0)
  await packing.focus()
  await packing.press('ArrowDown')
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-packing',
    'compact'
  )
  await packing.press('Tab')
  await expect(enlarge).toBeFocused()
  await enlarge.press('Space')
  await expect(enlarge).toBeChecked()
  await expect.poll(overflow).toBeGreaterThan(0)
  await enlarge.press('Tab')
  await expect(tree).toBeFocused()
  await tree.press('ArrowRight')
  await expect.poll(scroll).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )

  await tree.press('Shift+Tab')
  await expect(enlarge).toBeFocused()
  await enlarge.press('Space')
  await expect.poll(overflow).toBe(0)
  await expect.poll(scroll).toBe(0)
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-packing',
    'compact'
  )
  await expect(tree.locator('.packing-card')).toHaveCount(11)
  await page.setViewportSize({ width: 1440, height: 844 })
  await expect(enlarge).toBeHidden()
})
