import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('neighbors load, a step goes back, and the graph survives a reload', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  const url =
    '/storybook/iframe.html?id=explore-step-by-step--explore&viewMode=story'
  await page.goto(url)
  const graph = page.getByRole('group', { name: 'Train lines', exact: true })
  const cities = graph.getByRole('group', { name: 'Nodes' }).getByRole('option')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const canvas = graph.locator('canvas').first()
  /** The picture, as soon as nothing moves. */
  async function settled() {
    let picture = ''
    await expect(async () => {
      const last = picture
      picture = await canvas.evaluate((element: HTMLCanvasElement) =>
        element.toDataURL()
      )
      expect(picture).toBe(last)
    }).toPass()
    return picture
  }
  const all = ['Berlin', 'Hamburg', 'Leipzig', 'Prague']

  await expect(cities).toHaveText(['Berlin'])
  await expect(button('Undo')).toBeDisabled()
  await button('Restore').click()
  await expect(page.getByRole('status')).toHaveText('Nothing is saved yet.')
  await settled()
  // The only city is in the middle.
  const { width, height } = (await graph.boundingBox())!
  await graph.click({ position: { x: width / 2, y: height / 2 } })
  await expect(cities).toHaveText(all)
  await button('Undo').click()
  await expect(cities).toHaveText(['Berlin'])
  await settled()
  const [x, y] = await canvas.evaluate((element: HTMLCanvasElement) => {
    // Finds the only node. The camera may have moved with the others.
    const { width, height, clientWidth } = element
    const { data } = element.getContext('2d')!.getImageData(0, 0, width, height)
    for (let i = 0; i < data.length; i += 4)
      if (data[i]! < 100 && data[i + 2]! > 220 && data[i + 3] === 255) {
        const scale = clientWidth / width
        const pixel = i / 4
        return [(pixel % width) * scale, Math.floor(pixel / width) * scale + 6]
      }
    return [0, 0]
  })
  await graph.click({ position: { x, y } })
  await expect(cities).toHaveText(all)
  // The selection is not part of what the example saves.
  await graph.click({ position: { x: width - 10, y: 10 } })
  await page.mouse.move(0, 0)
  const before = await settled()

  await button('Save').click()
  await page.reload()
  await expect(cities).toHaveText(['Berlin'])
  await button('Restore').click()
  await expect(cities).toHaveText(all)
  await page.mouse.move(0, 0)
  expect(await settled()).toBe(before)

  const download = page.waitForEvent('download')
  await button('Picture').click()
  expect((await download).suggestedFilename()).toBe('cities.png')
  const files: string[] = []
  page.on('download', async (file) =>
    files.push(await readFile(await file.path(), 'utf8'))
  )
  await button('Tables').click()
  await expect.poll(() => files.length).toBe(2)
  expect(files.sort()[0]).toContain('id,label,country\r\nBerlin,Berlin,Germany')
  expect(errors).toEqual([])
})
