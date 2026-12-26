import { expect, test } from '@playwright/test'

test('Neo4j results grow by clicks and name missing nodes', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    '/storybook/iframe.html?id=neo4j--expand-on-click&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Research database' })
  const status = page.getByRole('status')
  const items = graph.getByRole('option')
  const onlyRelationships = page.getByRole('checkbox', {
    name: 'Return only relationships'
  })
  /** Clicks nodes of this color until the page says what is expected. */
  const click = (color: string, expected: string) =>
    expect(async () => {
      const points = await graph
        .locator('canvas')
        .first()
        .evaluate((canvas: HTMLCanvasElement, wanted) => {
          const { width, height, clientWidth } = canvas
          const { data } = canvas
            .getContext('2d')!
            .getImageData(0, 0, width, height)
          const scale = clientWidth / width
          const found: { x: number; y: number }[] = []
          for (let y = 0; y < height; y += 2)
            for (let x = 0; x < width; x += 2) {
              const i = (y * width + x) * 4
              const color = [data[i], data[i + 1], data[i + 2]]
                .map((part) => part!.toString(16).padStart(2, '0'))
                .join('')
              // The first pixel is the top of a node. Go a little into it.
              const point = { x: x * scale, y: y * scale + 6 }
              if (
                color === wanted &&
                found.every(
                  (p) => Math.hypot(p.x - point.x, p.y - point.y) > 50
                )
              )
                found.push(point)
            }
          return found
        }, color)
      for (const position of points) {
        await graph.click({ position, timeout: 1000 })
        if ((await status.textContent())?.includes(expected)) break
      }
      await expect(status).toContainText(expected, { timeout: 500 })
    }).toPass()

  await expect(items).toHaveText(['Cooler streets'])
  await click('b45309', 'since 2011. 4 nodes.')
  await onlyRelationships.check()
  await click('2563eb', '5 nodes. Node 4:demo:4 is not in')
  await onlyRelationships.uncheck()
  await click('94a3b8', '7 nodes.')
  await expect(items.filter({ hasText: /^Roofs that breathe$/ })).toHaveCount(1)
  expect(errors).toEqual([])
})
