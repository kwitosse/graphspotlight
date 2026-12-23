import { expect, test } from '@playwright/test'

const id = 'dendrogram-distance--read-the-distance-cut'
const title = 'Group nodes with a dendrogram'

for (const width of [1120, 320]) {
  test(`dendrogram-distance keeps the cut, picks and SVG aligned at ${width}px`, async ({
    page,
    request
  }) => {
    await page.setViewportSize({ width, height: 780 })
    const index = await (await request.get('/storybook/index.json')).json()
    expect(index.entries[id].name).toBe('Group nodes with a dendrogram')
    await page.goto('/storybook/iframe.html?id=' + id)
    await expect(
      page.getByRole('heading', { name: title, level: 1 })
    ).toBeVisible()
    const result = page.getByRole('status', { name: 'Distance cut result' })
    const cut = page.getByRole('slider', { name: 'Cut distance' })
    const selected = page.getByRole('combobox', { name: 'Selected service' })
    const groups = page.getByRole('list', { name: 'Groups at the cut' })
    const canvas = page
      .getByRole('region', { name: 'Service dendrogram' })
      .locator('canvas')
    await expect(result).toHaveText('Cut 3. Group containing A: A, B.')
    await expect(groups.getByRole('listitem')).toHaveText(['A, B', 'C', 'D'])

    const leaf = await selected
      .locator('option[value="c"]')
      .evaluate((option) => ({
        x: Number(option.dataset.x),
        y: Number(option.dataset.y)
      }))
    await canvas.click({ position: leaf })
    await expect(selected).toHaveValue('c')
    await expect(result).toHaveText('Cut 3. Group containing C: C.')
    await cut.focus()
    await cut.press('ArrowRight')
    await cut.press('ArrowRight')
    await expect(cut).toBeFocused()
    await expect(selected).toHaveValue('c')
    await expect(result).toHaveText('Cut 5. Group containing C: C, D.')
    await expect(groups.getByRole('listitem')).toHaveText(['A, B', 'C, D'])

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download diagram SVG' }).click()
    ])
    expect(download.suggestedFilename()).toBe('dendrogram-distance.svg')
    const stream = await download.createReadStream()
    let svg = ''
    for await (const chunk of stream) svg += String(chunk)
    const picture = await page.evaluate((xml) => {
      const parsed = new DOMParser().parseFromString(xml, 'image/svg+xml')
      const cut = parsed.querySelector('line[stroke="#8b2c57"]')
      return {
        parsed: !parsed.querySelector('parsererror'),
        ticks: [...parsed.querySelectorAll('text')].map(
          (label) => label.textContent
        ),
        line: ['x1', 'y1', 'x2', 'y2'].map((attribute) =>
          cut?.getAttribute(attribute)
        ),
        transform: cut?.parentElement?.getAttribute('transform'),
        routes: [...parsed.querySelectorAll('path')]
          .map((path) =>
            [
              ...(path.getAttribute('d') ?? '').matchAll(
                /[ML]([\d.-]+) ([\d.-]+)/g
              )
            ].map(([, x, y]) => [Number(x), Number(y)])
          )
          .filter((path) => path.length === 3)
      }
    }, svg)
    expect(picture.parsed).toBe(true)
    expect(picture.ticks).toEqual(
      expect.arrayContaining([
        '0',
        '2',
        '5',
        '7',
        'Distance',
        'Cut 5',
        'A',
        'B',
        'C',
        'D'
      ])
    )
    expect(picture.line).toEqual(['-28', '-120', '232', '-120'])
    expect(picture.routes).toHaveLength(6)
    const matrix = picture.transform
      ?.match(/^matrix\(([^)]+)\)$/)?.[1]
      .split(' ')
      .map(Number)
    expect(matrix).toHaveLength(6)
    const mergeLevels = picture.routes
      .map(([start, elbow, end]) => {
        expect(start[1]).toBeCloseTo(elbow[1])
        expect(elbow[0]).toBeCloseTo(end[0])
        return (matrix![5] - start[1]) / matrix![3] / 24
      })
      .sort((a, b) => a - b)
    for (const [index, distance] of [2, 2, 5, 5, 7, 7].entries())
      expect(mergeLevels[index]).toBeCloseTo(distance)

    await expect(cut).toHaveValue('5')
    await expect(selected).toHaveValue('c')
    await selected.focus()
    await selected.press('End')
    await expect(selected).toBeFocused()
    await expect(result).toHaveText('Cut 5. Group containing D: C, D.')
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)
  })
}
