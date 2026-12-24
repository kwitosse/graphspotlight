import { expect, test } from '@playwright/test'

test('real Canvas wraps CJK/RTL, truncates and retains accessible full text after style/font refresh', async ({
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
      this.canvas.dataset.textDraws = '[]'
      this.canvas.dataset.drawGeneration = String(
        Number(this.canvas.dataset.drawGeneration ?? 0) + 1
      )
      return clear.call(this, x, y, width, height)
    }
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      const draws = JSON.parse(
        this.canvas.dataset.textDraws ?? '[]'
      ) as unknown[]
      draws.push({
        text,
        x,
        y,
        width: this.measureText(text).width,
        direction: this.direction,
        baseline: this.textBaseline
      })
      this.canvas.dataset.textDraws = JSON.stringify(draws)
      return fill.call(this, text, x, y)
    }
  })
  await page.goto('/vanilla/custom-styles/')
  const graph = page.locator('#multiline-graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  const canvas = graph.locator('canvas')
  type Draw = {
    text: string
    x: number
    y: number
    width: number
    direction: string
    baseline: string
  }
  const draws = () =>
    canvas.evaluate(
      (element) =>
        JSON.parse(
          (element as HTMLCanvasElement).dataset.textDraws ?? '[]'
        ) as Draw[]
    )
  // Labels can follow a moment after the first frame.
  await expect.poll(async () => (await draws()).length).toBeGreaterThan(5)
  const initial = await draws()
  expect(initial.length).toBeGreaterThanOrEqual(6)
  expect(initial.length).toBeLessThanOrEqual(9)
  expect(initial.some((line) => line.text.endsWith('…'))).toBe(true)
  expect(
    initial.every(
      (line) => line.width <= 180.01 && line.baseline === 'alphabetic'
    )
  ).toBe(true)
  expect(
    initial.some(
      (line) => /[\u0600-\u06ff]/u.test(line.text) && line.direction === 'rtl'
    )
  ).toBe(true)
  expect(initial.some((line) => /[\u3000-\u9fff]/u.test(line.text))).toBe(true)
  const latin = initial.filter((line) => line.x === initial[0].x)
  expect(latin[1].y - latin[0].y).toBeCloseTo(24)
  const labels = page.getByRole('list', { name: 'Complete graph labels' })
  const fullText = await labels.textContent()
  expect(fullText).toContain('with more details')
  expect(fullText).toContain('空白のない文章でも読みやすく表示できます')
  expect(
    await canvas.evaluate((element) => {
      const surface = element as HTMLCanvasElement
      const pixels = surface
        .getContext('2d')!
        .getImageData(0, 0, surface.width, surface.height).data
      let backing = 0
      let darkText = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 224 && pixels[i + 1] === 242 && pixels[i + 2] === 254)
          backing++
        if (pixels[i] === 30 && pixels[i + 1] === 41 && pixels[i + 2] === 59)
          darkText++
      }
      return backing > 1000 && darkText > 50
    })
  ).toBe(true)
  await page.getByRole('button', { name: 'Use narrow labels' }).click()
  await expect
    .poll(async () => (await draws()).every((line) => line.width <= 100.01))
    .toBe(true)
  expect(await labels.textContent()).toBe(fullText)
  const generation = Number(await canvas.getAttribute('data-draw-generation'))
  await page.evaluate(() =>
    document.fonts.dispatchEvent(new Event('loadingdone'))
  )
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-draw-generation')))
    .toBeGreaterThan(generation)
  expect(await labels.textContent()).toBe(fullText)
})

test('the complete source identifier wraps within the narrow page', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/vanilla/custom-styles/')
  await expect(page.locator('#multiline-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )

  const labels = page.getByRole('list', { name: 'Complete graph labels' })
  const investigation = labels
    .getByRole('listitem')
    .filter({ hasText: 'Investigation' })
  await expect(investigation).toBeVisible()
  const identifier = (await investigation.textContent())?.split('\n').at(-1)
  expect(identifier).toBe(
    'paymentRe\u0301conciliationProdEuCentralLedgerBatch20261123T142357Z78ce6c5d16914edbb487f0f78fc6481d'
  )

  const overflow = await labels.evaluate((list) => {
    const documentRoot = list.ownerDocument.documentElement
    return {
      labelList: list.scrollWidth - list.clientWidth,
      page: documentRoot.scrollWidth - documentRoot.clientWidth
    }
  })
  expect(overflow).toEqual({ labelList: 0, page: 0 })
})
