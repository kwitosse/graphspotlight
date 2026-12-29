import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './card-focus-page'

let script: string
test.beforeAll(async () => {
  script = await bundle('card-focus-page.tsx')
})
test.beforeEach(async ({ page }) => {
  await page.setContent(
    '<style>body{margin:0}</style><div id="root"></div><button>After</button>'
  )
  await page.addScriptTag({ content: script })
  await page.getByRole('button', { name: 'First Node 0' }).waitFor()
  await page.waitForTimeout(300)
})

const camera = (page: Page) => page.evaluate(() => window.cardFocus.camera())
/** Whether the whole card around the focus is inside the graph. */
const isCardShown = (page: Page) =>
  page.evaluate(() => {
    const card = document.activeElement!.closest('[data-graphspotlight-card]')!
    const { left, top, right, bottom } = card.getBoundingClientRect()
    return left >= 0 && top >= 0 && right <= 640 && bottom <= 480
  })

test('the camera follows the Tab key to a card outside of the view', async ({
  page
}) => {
  const start = await camera(page)
  await page.getByRole('button', { name: 'First Node 0' }).focus()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Second Node 0' })
  ).toBeFocused()
  // What people see already stays where it is.
  expect((await camera(page)).center).toEqual(start.center)

  for (const name of ['Node 1', 'Node 2']) {
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('button', { name: `First ${name}` })
    ).toBeFocused()
    await expect.poll(() => isCardShown(page)).toBe(true)
    const { center, zoom } = await camera(page)
    expect(zoom).toBe(start.zoom)
    await page.keyboard.press('Tab')
    await expect(
      page.getByRole('button', { name: `Second ${name}` })
    ).toBeFocused()
    expect((await camera(page)).center).toEqual(center)
  }
  expect(await page.evaluate(() => window.cardFocus.moves())).toBe(2)

  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(
    page.getByRole('button', { name: 'Second Node 1' })
  ).toBeFocused()
  await expect.poll(() => isCardShown(page)).toBe(true)
})

test('the camera shows the focused button of a card larger than the graph', async ({
  page
}) => {
  await page.evaluate(() => window.cardFocus.look(0, 0, 5))
  await page.getByRole('button', { name: 'First Node 0' }).focus()
  await page.keyboard.press('Tab')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { left, top, right, bottom } =
          document.activeElement!.getBoundingClientRect()
        return left >= 0 && top >= 0 && right <= 640 && bottom <= 480
      })
    )
    .toBe(true)
})

test('the camera ends at the last card when the Tab key repeats quickly', async ({
  page
}) => {
  await page.getByRole('button', { name: 'Second Node 0' }).focus()
  // Both in one frame, so the page still shows the first camera.
  await page.evaluate(() => {
    const buttons = document.querySelectorAll('button')
    buttons[2].focus()
    buttons[4].focus()
  })
  await expect(page.getByRole('button', { name: 'First Node 2' })).toBeFocused()
  await expect.poll(() => isCardShown(page)).toBe(true)
  expect((await camera(page)).center.x).toBeCloseTo(1_200 + 100 + 24 - 320, 0)
})

test('a press on a button at the edge does not move the camera', async ({
  page
}) => {
  await page.evaluate(() => window.cardFocus.look(290, 0, 1))
  const before = await camera(page)
  const box = (await page
    .getByRole('button', { name: 'First Node 0' })
    .boundingBox())!
  await page.mouse.click(Math.max(2, box.x + box.width - 5), box.y + 5)
  await expect(page.getByRole('button', { name: 'First Node 0' })).toBeFocused()
  expect((await camera(page)).center).toEqual(before.center)
})
