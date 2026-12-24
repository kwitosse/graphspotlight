import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function downloadSvg(page: Page) {
  const download = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  const file = await download
  expect(file.suggestedFilename()).toBe('proof-decision.svg')
  return readFile((await file.path())!, 'utf8')
}

function inspectSvg(page: Page, source: string) {
  return page.evaluate((source) => {
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
    const labels = [...svg.querySelectorAll('text')].map((text) => ({
      label: text.textContent?.trim(),
      weight: text.getAttribute('font-weight')
    }))
    const edges = [...svg.querySelectorAll('g[stroke-linecap]')].map((edge) => {
      const path = edge.querySelector('path')!
      const coords = path
        .getAttribute('d')!
        .match(/-?(?:\d+\.?\d*|\.\d+)/g)!
        .map(Number)
      const arrow = edge.querySelector('polygon')
      return {
        from: coords.slice(0, 2),
        to: coords.slice(-2),
        stroke: path.getAttribute('stroke'),
        width: Number(path.getAttribute('stroke-width')),
        arrow: arrow?.getAttribute('points')?.split(/[ ,]+/).map(Number),
        arrowStroke: arrow?.getAttribute('fill')
      }
    })
    return {
      invalid: !!svg.querySelector('parsererror, foreignObject, image'),
      diamonds: svg.querySelectorAll('path[fill="#f1d485"]').length,
      labels,
      edges
    }
  }, source)
}

test('proof-decision uses native keyboard controls and preserves both directed outcomes in SVG', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (
      text,
      x,
      y,
      maxWidth
    ) {
      const canvas = this.canvas
      if (canvas.closest('[role="img"]')) {
        const labels = JSON.parse(canvas.dataset.labels ?? '{}')
        const metrics = this.measureText(text)
        const transform = this.getTransform()
        const start = transform.transformPoint(
          new DOMPoint(
            x - metrics.actualBoundingBoxLeft,
            y - metrics.actualBoundingBoxAscent
          )
        )
        const end = transform.transformPoint(
          new DOMPoint(
            x + metrics.actualBoundingBoxRight,
            y + metrics.actualBoundingBoxDescent
          )
        )
        labels[text] = [start.x, start.y, end.x, end.y]
        canvas.dataset.labels = JSON.stringify(labels)
      }
      if (maxWidth === undefined) original.call(this, text, x, y)
      else original.call(this, text, x, y, maxWidth)
    }
  })
  await page.goto(
    '/storybook/iframe.html?id=proof-decision--follow-checklist-outcome'
  )
  const checkbox = page.getByRole('checkbox', { name: 'Checklist complete' })
  const status = page.getByRole('status', { name: 'Next step' })
  const words = [
    'Complete?',
    'Draft',
    'No',
    'Revise draft',
    'Send to proof',
    'Yes'
  ]
  const download = page.getByRole('button', { name: 'Download SVG' })
  await expect(
    page.getByRole('img', { name: /Yes leads to Send to proof/ })
  ).toBeVisible()
  const canvas = page.locator('[role="img"] canvas')
  await expect
    .poll(async () =>
      Object.keys(
        JSON.parse((await canvas.getAttribute('data-labels')) ?? '{}')
      ).sort()
    )
    .toEqual(words)
  const labels = JSON.parse(
    (await canvas.getAttribute('data-labels'))!
  ) as Record<string, [number, number, number, number]>
  for (const [i, word] of words.entries()) {
    const [left, top, right, bottom] = labels[word]
    for (const next of words.slice(i + 1)) {
      const [nextLeft, nextTop, nextRight, nextBottom] = labels[next]
      expect(
        left < nextRight &&
          nextLeft < right &&
          top < nextBottom &&
          nextTop < bottom,
        word + ' against ' + next
      ).toBe(false)
    }
  }
  await expect(status).toHaveText('No · Revise draft')
  await expect(checkbox).not.toBeChecked()
  await checkbox.focus()
  await page.keyboard.press('Tab')
  await expect(download).toBeFocused()
  const initialSource = await downloadSvg(page)
  const initial = await inspectSvg(page, initialSource)

  await page.keyboard.press('Shift+Tab')
  await expect(checkbox).toBeFocused()
  await page.keyboard.press('Space')
  await expect(checkbox).toBeFocused()
  await expect(checkbox).toBeChecked()
  await expect(status).toHaveText('Yes · Send to proof')
  await page.keyboard.press('Tab')
  await expect(download).toBeFocused()
  const confirmedSource = await downloadSvg(page)
  const confirmed = await inspectSvg(page, confirmedSource)

  const active = { stroke: '#195a89', width: 5, arrowStroke: '#195a89' }
  const inactive = { stroke: '#647887', width: 2, arrowStroke: '#647887' }
  for (const image of [initial, confirmed]) {
    expect(image).toMatchObject({ invalid: false, diamonds: 1 })
    expect(image.labels.map(({ label }) => label).sort()).toEqual(words)
    expect(image.edges).toHaveLength(3)
    for (const edge of image.edges) {
      expect(edge.from[0]).toBeLessThan(edge.to[0])
      expect(edge.arrow).toHaveLength(6)
      // The line stops inside the arrow, so that its tip stays sharp.
      const [x, y] = edge.arrow!
      const gap = Math.hypot(x - edge.to[0], y - edge.to[1])
      expect(gap).toBeGreaterThan(edge.width)
      expect(gap).toBeLessThan(edge.width * 1.4)
    }
    const [, yes, no] = image.edges
    expect(yes.to[1]).toBeLessThan(yes.from[1])
    expect(no.to[1]).toBeGreaterThan(no.from[1])
  }
  expect(initial.edges).toMatchObject([inactive, inactive, active])
  expect(confirmed.edges).toMatchObject([inactive, active, inactive])
  expect(initial.labels.find(({ label }) => label === 'No')?.weight).toBe('700')
  expect(confirmed.labels.find(({ label }) => label === 'Yes')?.weight).toBe(
    '700'
  )
  // Graph exports may translate the crop origin to fit the current appearance.
  const geometry = (edges: typeof initial.edges) => {
    const origin = edges[0].from
    const relative = (coords: number[]) =>
      coords.map((value, i) => Math.round((value - origin[i % 2]) * 1000))
    return edges.map(({ from, arrow }) => ({
      from: relative(from),
      arrow: relative(arrow!)
    }))
  }
  expect(geometry(initial.edges)).toEqual(geometry(confirmed.edges))

  await page.keyboard.press('Shift+Tab')
  await expect(checkbox).toBeFocused()
  await page.keyboard.press('Space')
  await expect(status).toHaveText('No · Revise draft')
  await page.keyboard.press('Tab')
  expect(await downloadSvg(page)).toBe(initialSource)
  await testInfo.attach('incomplete.svg', {
    body: initialSource,
    contentType: 'image/svg+xml'
  })
  await testInfo.attach('complete.svg', {
    body: confirmedSource,
    contentType: 'image/svg+xml'
  })
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'export function ProofDecision'
  )
})
