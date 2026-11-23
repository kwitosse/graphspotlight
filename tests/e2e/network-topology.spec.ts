import { expect, test } from '@playwright/test'

test('bundled router and switch SVGs paint automatically and export as PNG', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/network-topology/')
  await expect(page.locator('#asset-status')).toHaveAttribute(
    'data-state',
    'ready'
  )
  const canvas = page.locator('#graph canvas').first()
  // Confirm actual SVG colors on the Canvas, not just successful image requests
  // or the gray loading placeholder supplied by the image visual.
  await expect
    .poll(async () =>
      canvas.evaluate((element) => {
        const canvas = element as HTMLCanvasElement
        const { data } = canvas
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height)
        let blue = 0,
          teal = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] === 37 && data[i + 1] === 99 && data[i + 2] === 235)
            blue++
          if (data[i] === 15 && data[i + 1] === 118 && data[i + 2] === 110)
            teal++
        }
        return blue > 100 && teal > 100
      })
    )
    .toBe(true)

  const point = await canvas.evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const { data } = canvas
      .getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 37 && data[i + 1] === 99 && data[i + 2] === 235) {
        const ratio = canvas.width / canvas.clientWidth
        return {
          x: ((i / 4) % canvas.width) / ratio,
          y: Math.floor(i / 4 / canvas.width) / ratio
        }
      }
    }
    throw new Error('Router SVG was not painted')
  })
  await canvas.click({ position: point })
  await expect(page.locator('#selection')).toContainText('Edge router')
  await page.getByRole('button', { name: 'Office switch', exact: true }).click()
  await expect(page.locator('#selection')).toHaveText(
    'Office switch · 10.0.10.2 · Office VLAN · 24 ports'
  )
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await expect(page.locator('#download')).toHaveAttribute(
    'href',
    /^data:image\/png;base64,/
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Fit network' }).click()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await expect(canvas).toBeVisible()
  await page.getByRole('button', { name: 'Lab switch', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#selection')).toContainText('Lab switch')
  expect(errors).toEqual([])
})

test('docs catalog links the network SVG example and guide', async ({
  page
}) => {
  await page.goto('/docs/examples/')
  const card = page.locator('[data-example-id="vanilla-network-topology"]')
  await card.getByRole('link', { name: 'Live demo:' }).click()
  await expect(page.locator('#asset-status')).toHaveAttribute(
    'data-state',
    'ready'
  )
  await page.goto('/docs/guides/network-topology.html')
  await page
    .getByRole('link', { name: 'Open the live router and switch example' })
    .click()
  await expect(page.locator('#asset-status')).toHaveAttribute(
    'data-state',
    'ready'
  )
})
