import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, id: string) => {
  await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
  const canvas = page.locator('.example-stage canvas').first()
  await expect(canvas).toBeVisible()
  return {
    status: page.locator('.example-stage .status'),
    pixels: () => canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())
  }
}

test('new nodes find a place without positions', async ({ page }) => {
  const { status, pixels } = await open(
    page,
    'no-positions--draw-without-positions'
  )
  await expect(status).toContainText('15 names')
  const before = await pixels()
  await page.getByLabel('Add the Slavic languages').check()
  await expect(status).toContainText('20 names')
  await expect.poll(pixels).not.toBe(before)
})

test('a dragged station reports its new position', async ({ page }) => {
  const { status } = await open(page, 'own-positions--use-your-own-positions')
  await expect(status).toContainText('exactly where the data puts it')
  const canvas = page.locator('.example-stage canvas').first()
  // Central Station is the first station right of the middle in its row.
  const at = await canvas.evaluate((node: HTMLCanvasElement) => {
    const { width, height } = node.getBoundingClientRect()
    return { width, height }
  })
  const box = (await canvas.boundingBox())!
  let moved = false
  for (let x = at.width * 0.5; x < at.width * 0.75 && !moved; x += 10) {
    await page.mouse.move(box.x + x, box.y + at.height * 0.47)
    await page.mouse.down()
    await page.mouse.move(box.x + x + 40, box.y + at.height * 0.47 + 40, {
      steps: 4
    })
    await page.mouse.up()
    moved = (await status.innerText()).includes('is now at')
  }
  expect(moved).toBe(true)
})

test('label spacing changes the force layout', async ({ page }) => {
  const { status, pixels } = await open(
    page,
    'label-room--leave-room-for-labels'
  )
  await expect(status).toContainText('Wide spacing')
  const before = await pixels()
  await page.getByLabel('Leave room for labels').uncheck()
  await expect(status).toContainText('Standard spacing')
  await expect.poll(pixels).not.toBe(before)
})

test('both components draw the recipe', async ({ page }) => {
  const { status } = await open(page, 'smaller-download--ship-smaller-graph')
  // tests/bundle-size.test.ts compares the sizes themselves with the build.
  await expect(status).toContainText(/\d+ KB download\. Without image export/)
  await page.getByRole('radio', { name: 'Graph', exact: true }).check()
  await expect(status).toContainText(/\d+ KB download\. With image export/)
  await expect(page.locator('.example-stage canvas').first()).toBeVisible()
})

test('a data mistake names the record to fix', async ({ page }) => {
  const { status } = await open(page, 'data-mistake--find-data-mistake')
  await expect(status).toContainText('Fix Flight 104')
  await expect(status).toContainText('Berlni')
  await page.getByRole('radio', { name: 'Same flight twice' }).check()
  await expect(status).toContainText(/Fix Flight 104: .*duplicate/i)
  await page.getByRole('radio', { name: 'Correct' }).check()
  await expect(status).toContainText('No mistakes')
})

test('the landing page explains what depends on a service', async ({
  page
}) => {
  const { status } = await open(page, 'start--find-a-feature')
  await page.getByRole('searchbox', { name: 'Find a service' }).fill('pay')
  await page.getByRole('button', { name: 'Payments', exact: true }).click()
  await expect(status).toContainText('Checkout, Gateway, Website, Mobile app')
})

test('the frames hold only the controls that carry the message', async ({
  page
}) => {
  const demo = async (id: string) => {
    await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
    const frame = page.frameLocator('iframe.catalog-frame')
    await expect(frame.locator('canvas').first()).toBeVisible()
    return frame
  }
  for (const id of ['vanilla-quick-start', 'react-quick-start']) {
    const frame = await demo('data-demos--' + id)
    await expect(frame.getByRole('button')).toHaveText(['Add Payments'])
    await frame.getByRole('button').click()
    await expect(frame.getByText('Payments added.')).toBeVisible()
  }

  const records = await demo('data-demos--vanilla-first-graph')
  await records.getByRole('textbox').fill('{')
  await records.getByRole('button', { name: 'Load records' }).click()
  await expect(records.locator('#status')).toContainText('previous graph kept')

  const tables = await demo('edit-demos--vanilla-csv-import')
  await expect(tables.locator('#status')).toHaveText(
    'Imported 7 nodes and 8 edges.'
  )
  const links = tables.getByLabel('Edge table')
  await links.fill((await links.inputValue()) + '\ndairy,market')
  await tables.getByRole('button', { name: 'Import graph' }).click()
  await expect(tables.locator('#status')).toHaveText(
    'Imported 7 nodes and 9 edges.'
  )
})
