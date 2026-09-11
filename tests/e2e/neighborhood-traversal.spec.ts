import { expect, test } from '@playwright/test'

test('bounded traversal explains distances and changes real Canvas highlights with limits', async ({
  page
}) => {
  await page.goto('/vanilla/bounded-traversal/')
  const canvas = page.locator('#graph canvas')
  const rows = page.locator('#visits tr')
  const countAmber = () =>
    canvas.evaluate((element) => {
      const surface = element as HTMLCanvasElement
      const pixels = surface
        .getContext('2d')!
        .getImageData(0, 0, surface.width, surface.height).data
      let count = 0
      for (let index = 0; index < pixels.length; index += 4) {
        if (
          pixels[index] === 217 &&
          pixels[index + 1] === 119 &&
          pixels[index + 2] === 6 &&
          pixels[index + 3] === 255
        )
          count += 1
      }
      return count
    })
  await expect(canvas).toBeVisible()
  await expect(rows).toHaveCount(4)
  await expect(page.locator('#status')).toHaveText(
    '4 services reached. Limited result: maximum hop distance reached.'
  )
  await expect(page.locator('[data-node-id="db"]')).toContainText(
    'via api-worker, worker-db'
  )
  await expect(page.locator('[data-node-id="db"] td').nth(1)).toHaveText('2')
  await expect.poll(countAmber).toBeGreaterThan(100)
  const initialAmber = await countAmber()

  await page.getByLabel('Maximum hops').fill('3')
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(rows).toHaveCount(5)
  await expect(page.locator('[data-node-id="archive"] td').nth(1)).toHaveText(
    '3'
  )
  await expect(page.locator('#status')).toContainText(
    'Complete reachable neighborhood.'
  )
  await expect.poll(countAmber).toBeGreaterThan(initialAmber)

  await page.getByLabel('Maximum services').fill('2')
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(rows).toHaveCount(2)
  await expect(page.locator('#status')).toHaveText(
    '2 services reached. Limited result: maximum service count reached.'
  )
  await expect(page.locator('[data-node-id="worker"]')).toContainText(
    'via api-worker'
  )
  await expect.poll(countAmber).toBeLessThan(initialAmber)
  await expect.poll(countAmber).toBeGreaterThan(100)
})

test('incoming traversal and isolated roots stay understandable on a narrow viewport', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/bounded-traversal/')
  await page
    .getByRole('combobox', { name: 'Direction', exact: true })
    .selectOption('in')
  await page.getByLabel('Maximum hops').fill('1')
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(page.locator('#visits tr')).toHaveCount(3)
  await expect(page.locator('[data-node-id="client"]')).toContainText(
    'via client-api'
  )
  await expect(page.locator('[data-node-id="worker"]')).toHaveCount(0)
  await expect(page.locator('#status')).toContainText(
    'maximum hop distance reached'
  )

  await page
    .getByRole('combobox', { name: 'Starting service', exact: true })
    .selectOption('isolated')
  await page.getByRole('button', { name: 'Explore', exact: true }).click()
  await expect(page.locator('#visits tr')).toHaveCount(1)
  await expect(page.locator('#status')).toHaveText(
    '1 service reached. Complete reachable neighborhood.'
  )
  await expect(page.locator('[data-node-id="isolated"]')).toContainText(
    'Starting service'
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})
