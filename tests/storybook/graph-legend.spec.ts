import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    // A missing favicon of the test server is not an error of the story.
    if (message.type() === 'error' && !message.location().url.endsWith('.ico'))
      errors.push(message.text())
  })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}

/** Waits until the graph stands still and returns its picture. */
async function settled(page: Page, name: string) {
  const canvas = page
    .getByLabel(name, { exact: true })
    .locator('canvas')
    .first()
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

test('a legend highlights and hides what it explains', async ({ page }) => {
  const errors = await open(page, 'legend')
  const legend = page.getByRole('group', { name: 'Legend', exact: true })
  const button = (name: string) =>
    legend.getByRole('button', { name, exact: true })
  await expect(legend.getByRole('button')).toHaveText([
    'App',
    'Service',
    'Database',
    'Other',
    'Request',
    'Message',
    'Planned'
  ])
  await expect(legend).toContainText('Requests per minute')
  const start = await settled(page, 'Services')

  await button('Database').hover()
  expect(await settled(page, 'Services')).not.toBe(start)
  await button('Database').click()
  await expect(button('Database')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.move(0, 0)
  const hidden = await settled(page, 'Services')
  expect(hidden).not.toBe(start)

  // With the keyboard: show it again and move on.
  await page.keyboard.press('Space')
  await expect(button('Database')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await expect(button('Other')).toBeFocused()
  await button('Other').blur()
  expect(await settled(page, 'Services')).toBe(start)

  const outside = page.getByRole('group', { name: 'Legende', exact: true })
  await outside.getByRole('button', { name: 'Viele', exact: true }).click()
  await expect(
    outside.getByRole('button', { name: 'Viele', exact: true })
  ).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('a legend works without React', async ({ page }) => {
  const errors = await open(page, 'legend-without-react')
  const legend = page.getByRole('group', { name: 'Network legend' })
  await legend.getByRole('button', { name: 'Slow', exact: true }).click()
  // The handles at a range of colors hide what is outside.
  const shortest = legend.getByRole('slider', { name: 'Shortest delay' })
  await shortest.press('PageUp')
  await expect(shortest).not.toHaveAttribute('aria-valuetext', '4')
  await page.getByRole('button', { name: 'Add an entry' }).click()
  await expect(legend.getByRole('button')).toHaveText([
    'Fine',
    'Slow',
    'No answer',
    'Backup line',
    'Gateway'
  ])
  await expect(
    legend.getByRole('button', { name: 'Slow', exact: true })
  ).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})
