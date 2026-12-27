import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('edits with keys and undoes everything, also after a layout', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=edit-commands--edit-commands&viewMode=story'
  )
  const map = page.getByRole('group', { name: 'Menu', exact: true })
  const said = page.locator('output').first()
  const dishes = page.getByRole('option')
  await map.scrollIntoViewIfNeeded()
  await pictureSettled(map.locator('canvas').first())
  const box = (await map.boundingBox())!
  const at = (x: number, y: number) =>
    [box.x + box.width / 2 + x, box.y + box.height / 2 + y] as const
  await expect(dishes).toHaveCount(7)

  await page.mouse.click(...at(-160, -50))
  await page.keyboard.press('Control+d')
  await expect(said).toHaveText('duplicate: 1 dishes and 0 links selected')
  await expect(dishes).toHaveCount(8)
  await page.keyboard.press('Control+a')
  await expect(said).toHaveText('select-all: 5 dishes and 3 links selected')
  await page.keyboard.press('Delete')
  await expect(dishes).toHaveCount(0)

  await page.keyboard.press('Control+z')
  await expect(dishes).toHaveCount(8)
  await page.mouse.move(...at(180, 20))
  await page.mouse.down()
  await page.mouse.move(...at(180, 90), { steps: 5 })
  await page.mouse.up()
  await expect(said).toHaveText(/^nodes:moved: 1 in version/)
  await page.getByRole('button', { name: 'Arrange' }).click()
  await expect(said).toHaveText('arranged, and you can still undo')

  const undo = page.getByRole('button', { name: 'Undo' })
  await undo.click()
  await undo.click()
  await expect(dishes).toHaveCount(7)
  await undo.click()
  await expect(said).toHaveText('No change. undo: nothing to do')

  await page.getByLabel('Lock the menu').check()
  await page.getByRole('button', { name: 'Select all' }).click()
  await expect(said).toHaveText('No change. select-all: the menu is locked')
})
