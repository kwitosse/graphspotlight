import { expect, test } from '@playwright/test'

test('own shapes and edge patterns are drawn by WebGL and Canvas, and exported', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=own-shapes-on-gpu--draw-own-shapes&viewMode=story'
  )
  const report = page.getByRole('status')
  const hasWebGL = await page.evaluate(
    () => document.createElement('canvas').getContext('webgl2') !== null
  )
  await expect(report).toContainText(
    `"paintedBy": "${hasWebGL ? 'webgl' : 'canvas'}"`
  )
  const graph = page.getByRole('region', { name: 'Graph with own shapes' })
  const before = await graph.screenshot()
  await page.getByRole('button', { name: 'Change the color' }).click()
  await expect
    .poll(async () => before.equals(await graph.screenshot()))
    .toBe(false)
  await page.getByRole('button', { name: 'Export PNG' }).click()
  await expect(report).toContainText('"type": "image/png"')
  await page.getByRole('button', { name: 'Draw with Canvas' }).click()
  await expect(report).toContainText('"asked": "canvas"')
  await expect(report).toContainText('"paintedBy": "canvas"')
})
