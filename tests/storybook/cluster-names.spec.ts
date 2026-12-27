import { expect, test } from '@playwright/test'

test('names the topics from far away and the episodes up close', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=overview-names--cluster-names&viewMode=story'
  )
  const zoom = async () =>
    parseInt(await page.getByLabel('Zoom').innerText(), 10)
  await expect.poll(zoom).toBeGreaterThan(0)
  expect(await zoom()).toBeLessThan(100)
  const canvas = page
    .getByRole('region', { name: 'Podcast episodes by topic' })
    .locator('canvas')
    .first()
  const far = await canvas.screenshot()
  await page.getByRole('button', { name: 'Zoom in on Space' }).click()
  await expect.poll(zoom).toBe(140)
  expect((await canvas.screenshot()).equals(far)).toBe(false)
  await page.getByRole('button', { name: 'Show all topics' }).click()
  await expect.poll(zoom).toBeLessThan(100)
})
