import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export const teamRerootId = 'team-reroot--change-team-perspective'
export const teamRerootTitle = 'Change the viewing root of a team tree'

export async function checkTeamReroot(page, { touch = false } = {}) {
  const picker = page.getByRole('combobox', { name: 'View from team' })
  const status = page.getByRole('status', { name: 'Team perspective' })
  const surface = page.getByRole('region', { name: 'Team tree canvas' })
  const canvas = surface.locator('canvas')
  const row = (id) => page.locator('[data-team="' + id + '"]')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const positions = () =>
    page
      .locator('[data-team]')
      .evaluateAll((items) =>
        Object.fromEntries(
          items.map((item) => [
            item.dataset.team,
            { x: Number(item.dataset.x), y: Number(item.dataset.y) }
          ])
        )
      )
  const links = () =>
    page
      .getByRole('list', { name: 'Original reporting links' })
      .getByRole('listitem')
      .evaluateAll((items) =>
        items.map((item) => ({
          id: item.dataset.edge,
          source: item.dataset.source,
          target: item.dataset.target,
          directed: item.dataset.directed,
          text: item.textContent
        }))
      )
  const rootPixel = async (id) => {
    const position = (await positions())[id]
    return canvas.evaluate((target, point) => {
      const x = Math.round((point.x * target.width) / target.clientWidth)
      const y = Math.round((point.y * target.height) / target.clientHeight)
      return Array.from(target.getContext('2d').getImageData(x, y, 1, 1).data)
    }, position)
  }
  const fits = async () => {
    const { width, height } = await canvas.boundingBox()
    const points = Object.values(await positions())
    return (
      points.length === 4 &&
      points.every(
        ({ x, y }) => x > 12 && x < width - 12 && y > 12 && y < height - 12
      )
    )
  }

  await expect(
    page.getByRole('heading', { name: teamRerootTitle, level: 1, exact: true })
  ).toBeVisible()
  await expect(row('operations')).toContainText('0 (viewing root)')
  await expect(canvas).toBeVisible()
  await expect.poll(() => rootPixel('operations')).toEqual([239, 197, 109, 255])
  const before = await positions()
  assert.ok(before.platform.y < before.runtime.y)
  const original = await links()
  assert.deepEqual(original, [
    {
      id: 'operations-platform',
      source: 'operations',
      target: 'platform',
      directed: 'true',
      text: 'Operations manages Platform'
    },
    {
      id: 'operations-services',
      source: 'operations',
      target: 'services',
      directed: 'true',
      text: 'Operations manages Services'
    },
    {
      id: 'platform-runtime',
      source: 'platform',
      target: 'runtime',
      directed: 'true',
      text: 'Platform manages Runtime'
    }
  ])

  if (touch) await button('Platform').tap()
  else {
    await button('Platform').focus()
    await page.keyboard.press('Space')
    await expect(button('Platform')).toBeFocused()
  }
  await expect(button('Platform')).toHaveAttribute('aria-pressed', 'true')
  if (touch) await picker.selectOption('runtime')
  else {
    await picker.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(picker).toBeFocused()
  }
  await expect(picker).toHaveValue('runtime')
  await expect(status).toHaveText('Viewing from Runtime. Selected Platform.')
  await expect(button('Platform')).toHaveAttribute('aria-pressed', 'true')
  await expect(row('runtime')).toContainText('0 (viewing root)')
  await expect(row('services').getByRole('cell')).toHaveText('3')
  assert.deepEqual(await links(), original)
  const after = await positions()
  assert.ok(after.platform.y > after.runtime.y)
  await expect.poll(() => rootPixel('runtime')).toEqual([239, 197, 109, 255])
  await expect.poll(fits).toBe(true)
  await picker.selectOption('operations')
  await expect(status).toHaveText('Viewing from Operations. Selected Platform.')
  await expect.poll(positions).toEqual(before)
  await picker.selectOption('runtime')
  await expect(status).toHaveText('Viewing from Runtime. Selected Platform.')
  assert.ok(
    await page.evaluate(
      () =>
        globalThis.document.documentElement.scrollWidth <=
        globalThis.document.documentElement.clientWidth
    )
  )

  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  const pick = (await positions()).services
  if (touch) await page.touchscreen.tap(box.x + pick.x, box.y + pick.y)
  else await page.mouse.click(box.x + pick.x, box.y + pick.y)
  await expect(button('Services')).toHaveAttribute('aria-pressed', 'true')
  await picker.selectOption('platform')
  await expect(status).toHaveText('Viewing from Platform. Selected Services.')
  await expect.poll(() => rootPixel('platform')).toEqual([239, 197, 109, 255])
  assert.deepEqual(await links(), original)

  await picker.selectOption('operations')
  await expect(status).toHaveText('Viewing from Operations. Selected Services.')
  await expect.poll(positions).toEqual(before)
  if (!touch) {
    await page.setViewportSize({ width: 320, height: 560 })
    await expect.poll(fits).toBe(true)
    await expect(status).toHaveText(
      'Viewing from Operations. Selected Services.'
    )
  }
}
