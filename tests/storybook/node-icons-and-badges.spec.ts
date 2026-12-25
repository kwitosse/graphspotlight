import { expect, test } from '@playwright/test'

test('from-data shows badges on the chosen corner and exports them', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=node-icons-and-badges--from-data&viewMode=story'
  )
  const canvas = page
    .getByRole('region', { name: 'Accounts under review' })
    .locator('canvas')
    .first()
  await expect(canvas).toBeVisible()

  /** The pixel on the edge of the badge of Anna, beside its number. */
  const at = (right: number, down: number) =>
    canvas.evaluate(
      (element: HTMLCanvasElement, [right, down]) => {
        const { clientWidth, clientHeight } = element
        const scale = element.width / clientWidth
        // Anna is at (-150, -50) with radius 16, drawn at zoom 1.4.
        const x = clientWidth / 2 + (-150 + right * 15.5) * 1.4
        const y = clientHeight / 2 + (-50 + down * 11.3) * 1.4
        return Array.from(
          element
            .getContext('2d')!
            .getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1)
            .data
        )
          .slice(0, 3)
          .join()
      },
      [right, down] as const
    )
  const red = '190,18,60'
  await expect.poll(() => at(1, -1)).toBe(red)
  await page.getByLabel('Alerts at').selectOption('bottom-right')
  await expect.poll(() => at(1, 1)).toBe(red)
  await expect.poll(() => at(1, -1)).not.toBe(red)

  await page.getByRole('button', { name: 'Export SVG' }).click()
  const picture = page.getByRole('img', { name: 'Exported graph' })
  await expect(picture).toBeVisible()
  const svg = decodeURIComponent((await picture.getAttribute('src'))!)
  expect(svg).toContain('>99+</text>')
  expect(svg).toMatch(/>Ledger[^<]*…</)
  expect(svg).toContain('data:image/png;base64,')
})
