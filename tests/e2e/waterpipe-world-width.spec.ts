import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('world-width Waterpipe scales the visible and pickable stroke and exports the zero-fill channel', async ({
  page
}) => {
  await page.goto('/vanilla/waterpipe/?width-unit=world')
  const badge = page.locator('.badges [data-edge=wan]')
  const canvas = page.locator('#graph canvas')
  const center = async () => {
    const box = (await badge.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const stats = () =>
    page.evaluate(() => {
      const demo = (
        window as unknown as {
          waterpipeDemo: {
            edgePicks(): number
            viewport(): { zoom: number }
          }
        }
      ).waterpipeDemo
      return { picks: demo.edgePicks(), zoom: demo.viewport().zoom }
    })
  const pixel = (point: { x: number; y: number }) =>
    canvas.evaluate((element, p) => {
      const canvas = element as HTMLCanvasElement
      const rect = canvas.getBoundingClientRect()
      const ratio = canvas.width / rect.width
      return [
        ...canvas
          .getContext('2d')!
          .getImageData(
            Math.round((p.x - rect.left) * ratio),
            Math.round((p.y - rect.top) * ratio),
            1,
            1
          ).data
      ].slice(0, 3)
    }, point)

  await expect(badge).toHaveText('0%')
  const base = await stats()
  const midpoint = await center()
  const offset = base.zoom * 11.5
  const outside = { x: midpoint.x, y: midpoint.y + offset }
  await expect.poll(() => pixel(midpoint)).toEqual([13, 38, 56])
  expect(await pixel(outside)).toEqual([248, 250, 252])
  await page.mouse.click(outside.x, outside.y)
  expect((await stats()).picks).toBe(base.picks)

  const zoom = page.getByRole('button', { name: 'Zoom in' })
  await zoom.click()
  await zoom.click()
  await expect
    .poll(async () => (await stats()).zoom)
    .toBeGreaterThan(base.zoom * 1.4)
  const next = await center()
  const inside = { x: next.x, y: next.y + offset }
  await expect.poll(() => pixel(inside)).not.toEqual([248, 250, 252])
  await page.mouse.click(inside.x, inside.y)
  expect((await stats()).picks).toBe(base.picks + 1)
  await expect(badge).toHaveText('0%')

  const exportButton = page.getByRole('button', { name: 'Export PNG' })
  await exportButton.hover()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
  const rendered = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  const pending = page.waitForEvent('download')
  await exportButton.click()
  const downloaded = await readFile((await (await pending).path())!)
  expect(`data:image/png;base64,${downloaded.toString('base64')}`).toBe(
    rendered
  )
})
