import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
const timeline = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true })

test('shares selection and filters between timeline and graph', async ({
  page
}) => {
  const errors = await open(page, 'event-timeline')
  const graph = page.getByRole('group', { name: 'Accounts', exact: true })
  const items = graph.getByRole('listbox', { name: 'Nodes and edges' })
  const events = timeline(page, 'Event timeline')
  const names = events.getByRole('rowheader')
  await expect(names).toHaveCount(7)
  await expect(names.first()).toContainText('Mila')

  await names.filter({ hasText: 'Quick Cash' }).click()
  await expect(
    items.getByRole('option', { name: /^Quick Cash/, selected: true })
  ).toBeAttached()
  await events.getByLabel('Sort rows').selectOption('Name')
  await expect(names.first()).toContainText('Aylin')

  await graph.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('checkbox', { name: /^City Bank/ }).uncheck()
  await expect(names).toHaveCount(4)
  await expect(names.first()).toContainText('Harbor Trade')
  expect(errors).toEqual([])
})

test('opens a crowd and moves through time with the keyboard', async ({
  page
}) => {
  const errors = await open(page, 'event-timeline')
  const chart = timeline(page, 'Event timeline').getByRole('listbox')
  const mark = chart.getByRole('option')
  await chart.focus()
  // Mila got money and sent it on within half an hour.
  await page.keyboard.press('End')
  await expect(mark).toHaveText(/2 events/)
  await page.keyboard.press('Enter')
  await expect(async () => {
    await page.keyboard.press('End')
    await expect(mark).toHaveText(/^Mila → Quick Cash/, { timeout: 200 })
  }).toPass()
  await page.keyboard.press('ArrowLeft')
  await expect(mark).toHaveText(/^Harbor Trade → Mila/)
  await page.keyboard.press('Space')
  await expect(mark).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('0')
  await expect(async () => {
    await page.keyboard.press('End')
    await expect(mark).toHaveText(/2 events/, { timeout: 200 })
  }).toPass()

  const german = timeline(page, 'Überweisungen im Lauf der Zeit')
  await german.scrollIntoViewIfNeeded()
  await expect(german.getByRole('rowheader').first()).toContainText(
    'Quick Cash'
  )
  await page.getByRole('button', { name: '14. März' }).click()
  await expect(page.getByLabel('Zeitraum')).toHaveText(
    '2026-03-14 – 2026-03-14'
  )
  await page.getByRole('button', { name: 'Ganze Zeit' }).click()
  await expect(page.getByLabel('Zeitraum')).toHaveText(
    '2026-02-02 – 2026-03-22'
  )
  expect(errors).toEqual([])
})

test('zooms with two fingers', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Needs the DevTools protocol.')
  const context = await browser.newContext({
    viewport: { width: 390, height: 800 },
    hasTouch: true
  })
  const page = await context.newPage()
  const errors = await open(page, 'event-timeline')
  const events = timeline(page, 'Event timeline')
  const chart = events.getByRole('listbox')
  await chart.scrollIntoViewIfNeeded()
  const before = await events
    .getByRole('slider')
    .first()
    .getAttribute('aria-valuetext')
  // iOS zooms into fields with smaller text.
  await expect(events.getByLabel('Sort rows')).toHaveCSS('font-size', '16px')
  const box = (await chart.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const session = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', apart = 0) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : [-apart, apart].map((offset, id) => ({ x: x + offset, y, id }))
    })
  await touch('touchStart', 20)
  for (const apart of [30, 45, 60, 75]) await touch('touchMove', apart)
  await touch('touchEnd')
  await expect(events.getByRole('slider').first()).not.toHaveAttribute(
    'aria-valuetext',
    before!
  )
  expect(errors).toEqual([])
  await context.close()
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'event-timeline-without-react')
  const events = timeline(page, 'Event timeline')
  await expect(events.getByRole('rowheader')).toHaveCount(6)
  await page.getByRole('button', { name: /^First two hours/ }).click()
  await expect(page.getByLabel('Last change')).toHaveText('8:00 to 10:00')
  await page.getByRole('button', { name: 'People and machines' }).click()
  await expect(events.getByRole('button', { name: /^People/ })).toBeVisible()
  await events.getByRole('button', { name: 'Pin Saw' }).click()
  await expect(page.getByLabel('Last change')).toHaveText('Pinned: Saw')
  await expect(events.getByRole('rowheader').first()).toContainText('Saw')
  expect(errors).toEqual([])
})
