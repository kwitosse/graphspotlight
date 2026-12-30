import { expect, test } from '@playwright/test'

test('two real Canvas labels on one edge keep distinct hover/click identities and accessible full text', async ({
  page
}) => {
  await page.addInitScript(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (
      x,
      y,
      width,
      height
    ) {
      this.canvas.dataset.labelProbe = '[]'
      return clear.call(this, x, y, width, height)
    }
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      const values = JSON.parse(
        this.canvas.dataset.labelProbe ?? '[]'
      ) as unknown[]
      values.push({ text, x, y })
      this.canvas.dataset.labelProbe = JSON.stringify(values)
      return fill.call(this, text, x, y)
    }
  })
  await page.goto('/vanilla/custom-styles/')
  const graph = page.locator('#additional-label-graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  await graph.scrollIntoViewIfNeeded()
  const canvas = graph.locator('canvas')
  const status = page.locator('#additional-label-status')
  const sourceVersion = await status.getAttribute('data-source-version')
  const labelPoint = async (prefix: string) => {
    const value = await canvas.evaluate((element, text) => {
      const values = JSON.parse(
        (element as HTMLCanvasElement).dataset.labelProbe ?? '[]'
      ) as { text: string; x: number; y: number }[]
      return values.find((item) => item.text.startsWith(text))!
    }, prefix)
    const box = (await canvas.boundingBox())!
    return { x: box.x + value.x, y: box.y + value.y - 4 }
  }
  // Read both now. A soft change paints stored pictures instead of texts.
  const weight = await labelPoint('Weight:')
  const role = await labelPoint('Role:')
  await page.mouse.move(weight.x, weight.y)
  await expect(status).toHaveAttribute('data-label-id', 'weight')
  await page.mouse.move(role.x, role.y)
  await expect(status).toHaveAttribute('data-label-id', 'role')
  await expect(status).toContainText('Full relationship details')
  await page.mouse.click(role.x, role.y)
  await expect(status).toHaveAttribute('data-selected-owner', 'trade')
  await expect(status).toHaveAttribute('data-label-id', 'role')
  await expect(status).toHaveAttribute('data-source-version', sourceVersion!)
  const list = page.getByRole('list', {
    name: 'Additional relationship labels'
  })
  await expect(
    list.getByRole('button', {
      name: 'Role: supplier Full relationship details'
    })
  ).toBeVisible()
  const companion = list.getByRole('button', { name: 'Weight: 42' })
  // Firefox can report the resting mouse again when the focus moves.
  await page.mouse.move(0, 0)
  await expect(status).toHaveAttribute('data-label-id', '')
  await companion.focus()
  await page.keyboard.press('Enter')
  await expect(status).toHaveAttribute('data-label-id', 'weight')
  await expect(status).toHaveAttribute('data-selected-owner', 'trade')
  await expect(status).toHaveAttribute('data-source-version', sourceVersion!)
  // The highlight fades in, so read the backing until the picture has settled.
  await expect
    .poll(() =>
      canvas.evaluate(async (element) => {
        const surface = element as HTMLCanvasElement
        const image = new Image()
        image.src = surface.toDataURL('image/png')
        await image.decode()
        const output = document.createElement('canvas')
        output.width = image.width
        output.height = image.height
        const context = output.getContext('2d')!
        context.drawImage(image, 0, 0)
        const pixels = context.getImageData(
          0,
          0,
          output.width,
          output.height
        ).data
        let labelBacking = 0
        for (let i = 0; i < pixels.length; i += 4)
          if (
            pixels[i] === 254 &&
            pixels[i + 1] === 243 &&
            pixels[i + 2] === 199
          )
            labelBacking++
        return labelBacking
      })
    )
    .toBeGreaterThan(200)
})
