import { expect, test } from '@playwright/test'

const path = '/react/knowledge-graph/'

test('neighbors load, filters hide and a slider fills its pipe', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  const graph = page.locator('.graph')
  await expect(graph).toHaveAttribute('aria-label', /with 11 nodes/)

  const details = page.getByRole('complementary', { name: 'Details' })
  await details.getByRole('button', { name: 'Night air transects' }).click()
  await details.getByRole('button', { name: 'Load 4 more' }).click()
  await expect(graph).toHaveAttribute('aria-label', /with 13 nodes/)

  const slider = details.getByRole('slider').first()
  await slider.focus()
  await page.keyboard.press('End')
  await expect(details.locator('output').first()).toHaveText('100 %')

  await page.getByRole('checkbox', { name: 'Person' }).uncheck({ force: true })
  await expect(graph).toHaveAttribute('aria-label', /with 10 nodes/)
  expect(errors).toEqual([])
})

test('the context menu works with the keyboard and starts a path search', async ({
  page
}) => {
  await page.goto(path)
  const details = page.getByRole('complementary', { name: 'Details' })
  await details.getByRole('button', { name: 'Night air transects' }).click()
  await page.locator('.graph').focus()
  await page.keyboard.press('Shift+F10')
  const menu = page.getByRole('menu', { name: 'Night air transects' })
  await expect(menu.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(page.locator('.graph')).toBeFocused()

  await page.keyboard.press('Shift+F10')
  await menu.getByRole('menuitem', { name: 'Find a path from here' }).click()
  await page.getByRole('searchbox').fill('urban climate')
  await page
    .getByRole('search')
    .getByRole('button', { name: 'Urban climate' })
    .click()
  await expect(page.locator('.notices')).toContainText('2 steps from')
})

test('the page follows the site appearance and fits a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await expect(page.locator('.graph')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})
