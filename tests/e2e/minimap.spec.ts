import { expect, test } from '@playwright/test'

test('overview follows visible groups and supports keyboard navigation without source edits', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const version = await graph.getAttribute('data-source-version')
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  const navigation = page.getByRole('group', {
    name: 'Dependency overview navigation',
    exact: true
  })
  await expect(navigation).toHaveAttribute('data-node-count', '3')
  await expect
    .poll(() =>
      navigation.evaluate((canvas) => {
        const context = (canvas as HTMLCanvasElement).getContext('2d')!,
          data = context.getImageData(
            0,
            0,
            (canvas as HTMLCanvasElement).width,
            (canvas as HTMLCanvasElement).height
          ).data
        let colored = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i] < 100 && data[i + 1] > 70) colored++
        return colored
      })
    )
    .toBeGreaterThan(5)
  const center = await graph.getAttribute('data-viewport-x')
  await navigation.focus()
  await navigation.press('ArrowRight')
  await expect(graph).not.toHaveAttribute('data-viewport-x', center!)
  await page
    .getByRole('button', { name: 'Collapse frontend', exact: true })
    .click()
  await expect(navigation).toHaveAttribute('data-node-count', '2')
  await page.getByRole('button', { name: 'Frontend only', exact: true }).click()
  await expect(navigation).toHaveAttribute('data-node-count', '1')
  await expect(graph).toHaveAttribute('data-source-version', version!)
  await page.getByRole('button', { name: 'Hide overview', exact: true }).click()
  await expect(navigation).toHaveCount(0)
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  await expect(navigation).toHaveAttribute('data-node-count', '1')
  expect(errors).toEqual([])
})

test('overview pointer drag and zoom do not leak graph picks and remain responsive after resize', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  const navigation = page.getByRole('group', {
    name: 'Dependency overview navigation',
    exact: true
  })
  const picked = await graph.getAttribute('data-picked-node')
  const zoom = Number(await graph.getAttribute('data-viewport-zoom'))
  await page
    .getByRole('button', { name: 'Dependency overview: zoom in', exact: true })
    .click()
  await expect
    .poll(async () => Number(await graph.getAttribute('data-viewport-zoom')))
    .toBeGreaterThan(zoom)
  const box = (await navigation.boundingBox())!,
    center = await graph.getAttribute('data-viewport-x')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 10)
  await page.mouse.up()
  await expect(graph).not.toHaveAttribute('data-viewport-x', center!)
  expect(await graph.getAttribute('data-picked-node')).toBe(picked)
  await page.setViewportSize({ width: 400, height: 720 })
  await expect(navigation).toBeVisible()
  await navigation.focus()
  await navigation.press('Home')
  await expect(navigation).toHaveAttribute('aria-disabled', 'false')
})
