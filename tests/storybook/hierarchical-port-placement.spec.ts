import { expect, test, type Locator } from '@playwright/test'

const title = 'Place a pipeline by its ports'
const story =
  '/storybook/iframe.html?id=hierarchical-port-placement--compare-fixed-ports&viewMode=story'
const exactHeading = { level: 1, name: title, exact: true } as const

function coordinate(diagram: Locator, node: string, axis: 'x' | 'y') {
  return diagram
    .locator('[data-node="' + node + '"]')
    .getAttribute(axis)
    .then(Number)
}

async function endpoints(diagram: Locator) {
  const [payload, retry] = await Promise.all(
    ['payload', 'retry'].map((edge) =>
      diagram
        .locator('[data-edge="' + edge + '"]')
        .evaluate((element: SVGPolylineElement) => ({
          from: element.dataset.from,
          to: element.dataset.to,
          start:
            element.points.getItem(0).x + ',' + element.points.getItem(0).y,
          end:
            element.points.getItem(element.points.length - 1).x +
            ',' +
            element.points.getItem(element.points.length - 1).y
        }))
    )
  )
  expect([payload.from, payload.to, retry.from, retry.to]).toEqual([
    'payload:out',
    'payload:in',
    'retry:out',
    'retry:in'
  ])
  expect(payload.start).not.toBe(retry.start)
  expect(payload.end).not.toBe(retry.end)
}

test('hierarchical-port-placement changes the node order before routing in both orientations', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(story)
  await expect(page.getByRole('heading', exactHeading)).toBeVisible()
  const status = page.getByRole('status', { name: 'Placement result' })
  const portMode = page.getByLabel('Port requirement')
  const orientation = page.getByLabel('Orientation')
  const control = page.getByRole('img', { name: 'Node-endpoint comparison' })
  const diagram = page.getByRole('img', { name: 'Port-aware placement' })
  for (const [direction, axis] of [
    ['LR', 'y'],
    ['TB', 'x']
  ] as const) {
    await orientation.selectOption(direction)
    await portMode.selectOption('fixed')
    await expect(status).toHaveText('Applied review-first (' + direction + ').')
    const stable = await control.innerHTML()
    const first = await coordinate(diagram, 'review', axis)
    expect(first).toBeLessThan(await coordinate(diagram, 'archive', axis))
    await endpoints(diagram)
    await portMode.selectOption('swapped')
    await expect(status).toHaveText(
      'Applied archive-first (' + direction + ').'
    )
    expect(await coordinate(diagram, 'review', axis)).toBeGreaterThan(
      await coordinate(diagram, 'archive', axis)
    )
    expect(await control.innerHTML()).toEqual(stable)
    await endpoints(diagram)
    await portMode.selectOption('fixed')
    await expect(status).toHaveText('Applied review-first (' + direction + ').')
    expect(await coordinate(diagram, 'review', axis)).toBe(first)
  }
  expect(errors).toEqual([])
})

test('hierarchical-port-placement keeps the last drawing on an impossible fixed request at 320px', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 840 })
  await page.goto(story)
  const status = page.getByRole('status', { name: 'Placement result' })
  const portMode = page.getByLabel('Port requirement')
  const diagram = page.getByRole('img', { name: 'Port-aware placement' })
  await expect(status).toHaveText('Applied review-first (LR).')
  await portMode.selectOption('alternative')
  await expect(status).toContainText('Applied outer-side (LR).')
  await expect(status).toContainText('Preferred assignment rejected.')
  await expect(diagram.locator('[data-port="copy:out"]')).toHaveAttribute(
    'data-side',
    'NORTH'
  )
  const accepted = await diagram.innerHTML()
  await portMode.focus()
  await portMode.press('End')
  await expect(portMode).toHaveValue('blocked')
  await expect(status).toHaveText(
    'Unsupported (LR). Payload and retry require separate physical outlets. The previous diagram is retained.'
  )
  await expect(portMode).toBeFocused()
  expect(await diagram.innerHTML()).toBe(accepted)
  await page.getByLabel('Orientation').selectOption('TB')
  await expect(status).toContainText('Unsupported (TB).')
  expect(await diagram.innerHTML()).toBe(accepted)
  await portMode.selectOption('alternative')
  await expect(status).toContainText('Applied outer-side (TB).')
  await expect(diagram.locator('[data-port="copy:out"]')).toHaveAttribute(
    'data-side',
    'WEST'
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )
})
