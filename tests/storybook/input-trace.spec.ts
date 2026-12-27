import { expect, test } from '@playwright/test'

test('records a selection with an update and replays it', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=input-trace--record-and-replay&viewMode=story'
  )
  const graph = page.getByRole('region', { name: 'Recorded graph' })
  await expect(graph.locator('canvas').first()).toBeVisible()
  const recording = page.getByLabel('Recording')
  const select = async () => {
    await graph.scrollIntoViewIfNeeded()
    const box = (await graph.boundingBox())!
    await page.mouse.move(box.x + 10, box.y + 10)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.move(box.x + box.width - 10, box.y + box.height - 10)
    await page.mouse.up()
  }
  const replay = async () => {
    await page.getByRole('button', { name: 'Replay the recording' }).click()
    await expect(page.getByRole('status')).toHaveText(
      'The replay did the same.'
    )
  }

  await page
    .getByRole('button', { name: 'Update the data during the selection' })
    .click()
  await select()
  await expect(recording).toContainText('"proposed"')
  await expect(recording).toContainText('"published"')
  await expect(recording).not.toContainText(/billing|ledger|payout/i)
  await replay()

  await page
    .getByRole('button', { name: 'Replace the graph during the selection' })
    .click()
  await select()
  await expect(recording).toContainText('"cancelled"')
  await expect(recording).not.toContainText('"proposed"')
  await replay()
})
