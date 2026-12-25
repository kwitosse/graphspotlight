import { expect, test, type Page } from '@playwright/test'
import { settledPixels } from '../e2e/support/canvas'

const open = (page: Page, story: string) =>
  page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

test('zooms, fits and shows an overview', async ({ page }) => {
  await open(page, 'controls-and-minimap')
  const controls = page.getByRole('group', { name: 'Graph controls' })
  await expect(controls).toBeVisible()
  await expect(page.getByText('6 services')).toBeVisible()
  const overview = page.getByRole('group', {
    name: 'Service overview',
    exact: true
  })
  await expect(overview.locator('canvas').first()).toBeVisible()
  const zoomIn = button(page, 'Zoom in')
  // The limit of the camera switches the button off.
  await expect(async () => {
    await zoomIn.click({ timeout: 500 }).catch(() => {})
    await expect(zoomIn).toBeDisabled({ timeout: 100 })
  }).toPass()
  await button(page, 'Show whole graph').click()
  await expect(zoomIn).toBeEnabled()
})

test('closes and opens nested groups', async ({ page }) => {
  await open(page, 'groups')
  const closed = page.getByLabel('Closed groups')
  await expect(closed).toHaveText('data')
  const data = button(page, 'Databases')
  await expect(data).toHaveText('+2')
  await data.click()
  await expect(closed).toHaveText('None')
  await expect(data).toHaveAttribute('aria-expanded', 'true')
  await button(page, 'Shop').click()
  await expect(closed).toHaveText('shop')
  await expect(data).toHaveCount(0)
  await expect(button(page, 'Shop')).toHaveText('+4')
  await button(page, 'Open all groups').click()
  await expect(data).toBeVisible()
})

test('adds nodes beside a group and shows every label', async ({ page }) => {
  await open(page, 'growing-group')
  const canvas = page
    .getByRole('group', { name: 'Growing shop', exact: true })
    .locator('canvas')
    .first()
  const few = await settledPixels(canvas)
  await page.getByLabel('Show every label').check()
  expect(await settledPixels(canvas)).not.toBe(few)
  await page.getByLabel('Show every label').uncheck()
  expect(await settledPixels(canvas)).toBe(few)

  // The button sits on the corner of the box, so it moves when the box grows.
  const corner = async () => {
    await settledPixels(canvas)
    return (await button(page, 'Shop').boundingBox())!
  }
  const before = await corner()
  for (let count = 0; count < 4; count++)
    await button(page, 'Add another service').click()
  await expect(page.getByRole('status')).toHaveText('8 services')
  expect(await corner()).toEqual(before)
  for (let count = 0; count < 8; count++)
    await button(page, 'Add to the shop').click()
  await expect(page.getByRole('status')).toHaveText('16 services')
  expect(await corner()).not.toEqual(before)
})

test('arranges groups in both reading directions', async ({ page }) => {
  await open(page, 'layered-groups')
  // The button of a group sits on the corner of its box.
  const corner = async (name: string) =>
    (await button(page, name).boundingBox())!
  await expect(button(page, 'Workshop')).toHaveText('−')
  await expect(async () => {
    expect((await corner('Workshop')).x).toBeGreaterThan(
      (await corner('Product')).x + 40
    )
  }).toPass()
  await button(page, 'Read from top to bottom').click()
  await expect(async () => {
    expect((await corner('Workshop')).y).toBeGreaterThan(
      (await corner('Product')).y + 40
    )
  }).toPass()
})

test('closes a branch and keeps the pressed node in place', async ({
  page
}) => {
  await open(page, 'collapsible-tree')
  await expect(button(page, 'Emil')).toHaveText('+2')
  const ben = button(page, 'Ben')
  // Wait until the first arrangement has settled.
  let before = await ben.boundingBox()
  await expect(async () => {
    const now = await ben.boundingBox()
    const same = now?.x === before?.x && now?.y === before?.y
    before = now
    expect(same).toBe(true)
  }).toPass()
  await ben.click()
  await expect(ben).toHaveText('+5')
  await expect(button(page, 'Emil')).toHaveCount(0)
  await expect(ben).toBeFocused()
  const after = (await ben.boundingBox())!
  // The text of the button grows around its center.
  expect(
    Math.abs(after.x + after.width / 2 - before!.x - before!.width / 2)
  ).toBeLessThan(2)
  expect(Math.abs(after.y - before!.y)).toBeLessThan(2)
  await page.keyboard.press('Enter')
  await expect(ben).toHaveText('−')
})

test('translates the controls and uses them outside the graph', async ({
  page
}) => {
  await open(page, 'customize-controls')
  const inside = page.getByRole('group', { name: 'Ansicht' })
  await expect(inside.getByRole('button')).toHaveCount(3)
  const outside = page.getByRole('group', { name: 'Zoom', exact: true })
  await expect(outside.getByRole('button')).toHaveCount(2)
  await expect(
    page.getByRole('group', { name: 'Übersicht', exact: true })
  ).toBeVisible()
  await button(page, 'Berlin').click()
  const canvas = page.getByRole('group', { name: 'Städte' }).locator('canvas')
  await expect
    .poll(() =>
      canvas.first().evaluate((element: HTMLCanvasElement) => {
        const { data } = element
          .getContext('2d')!
          .getImageData(element.width / 2, element.height / 2, 1, 1)
        return data[2]! - data[0]!
      })
    )
    .toBeGreaterThan(100)
})

test('opens and closes from the state of the app', async ({ page }) => {
  await open(page, 'own-buttons')
  const closed = page.getByLabel('Closed parts')
  await expect(button(page, 'frame')).toHaveText('−')
  await button(page, 'Show main parts only').click()
  await expect(closed).toHaveText('frame, wheels')
  await expect(button(page, 'frame')).toHaveText('+2')
  await page.getByLabel('Hide the saddle').check()
  await button(page, 'wheels').click()
  await expect(closed).toHaveText('frame')

  // Upstairs is one closed node above the shop. A click on it opens its box.
  const floors = page.getByRole('group', { name: 'Store floors' })
  const scan = () =>
    floors
      .locator('canvas')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => {
        const { width, height } = canvas
        const { data } = canvas
          .getContext('2d')!
          .getImageData(0, 0, width, height)
        const scale = width / canvas.getBoundingClientRect().width
        let top: { x: number; y: number } | undefined
        let nodes = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i]! < 70 && data[i + 2]! > 220 && data[i + 3] === 255) {
            const at = i / 4
            top ??= {
              x: (at % width) / scale,
              y: Math.floor(at / width) / scale + 8
            }
            nodes++
          }
        return { top, nodes }
      })
  await expect(async () => {
    const { top, nodes } = await scan()
    await floors.click({ position: top!, timeout: 1000 })
    await page.waitForTimeout(200)
    expect((await scan()).nodes).toBeGreaterThan(nodes * 1.2)
  }).toPass()
})

test('offers the same buttons without React', async ({ page }) => {
  await open(page, 'without-react')
  const branches = page.getByLabel('Branches')
  await expect(branches).toHaveText('home (home): open, docs (docs): open')
  await button(page, 'Help').click()
  await expect(button(page, 'Help')).toHaveText('+2')
  await button(page, 'docs').click()
  await expect(branches).toContainText('docs (docs): 2 hidden')
  await expect(button(page, 'Help')).toHaveCount(0)
})
