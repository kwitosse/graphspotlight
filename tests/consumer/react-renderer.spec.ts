import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('reattaches groups and layers after StrictMode and theme changes and exports the live view', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?demo=renderer')
  const host = page.locator('.graph')
  const status = page.getByRole('status')
  await expect(host).toHaveAttribute('data-mounted', '2')
  await expect(host).toHaveAttribute('data-retired', '1')
  await expect(status).toHaveText('Queue expanded. Guide visible. Selected c.')
  await page.getByLabel('Collapse input queue').check()
  await expect(status).toHaveText('Queue collapsed. Guide visible. Selected c.')
  await page.getByLabel('Dark theme').check()
  await expect(host).toHaveAttribute('data-mounted', '3')
  await expect(host).toHaveAttribute('data-retired', '2')
  await expect(status).toHaveText('Queue collapsed. Guide visible. Selected c.')

  const svgDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG' }).click()
  const svg = await readFile((await (await svgDownload).path())!, 'utf8')
  expect(svg).toContain('<svg')
  expect(svg).toContain('#2869ad')
  expect(svg).toContain('Input queue')

  const pngDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PNG' }).click()
  const png = await readFile((await (await pngDownload).path())!)
  expect(png.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  )

  await page.getByLabel('Show guide layer').uncheck()
  await expect(status).toHaveText('Queue collapsed. Guide hidden. Selected c.')
  await page.getByLabel('Dark theme').uncheck()
  await expect(host).toHaveAttribute('data-mounted', '4')
  await expect(host).toHaveAttribute('data-retired', '3')
  await expect(status).toHaveText('Queue collapsed. Guide hidden. Selected c.')
  expect(errors).toEqual([])
})
