import { expect, test, type Locator, type Page } from '@playwright/test'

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
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const slider = (page: Page) => page.getByRole('slider')
const showsTime = (page: Page, text: string | RegExp) =>
  expect(slider(page)).toHaveAttribute('aria-valuetext', text)

/** How many round shapes in the color of the nodes the graph shows. */
const countNodes = (graph: Locator) =>
  graph
    .locator('canvas')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, width, height)
      const isNode = (pixel: number) =>
        data[pixel * 4]! < 100 &&
        data[pixel * 4 + 2]! > 220 &&
        data[pixel * 4 + 3] === 255
      const seen = new Set<number>()
      let nodes = 0
      for (let start = 0; start < width * height; start++) {
        if (seen.has(start) || !isNode(start)) continue
        const stack = [start]
        seen.add(start)
        let size = 0
        while (stack.length > 0) {
          const pixel = stack.pop()!
          size++
          for (const next of [
            pixel - 1,
            pixel + 1,
            pixel - width,
            pixel + width
          ])
            if (!seen.has(next) && isNode(next)) {
              seen.add(next)
              stack.push(next)
            }
        }
        if (size > 30) nodes++
      }
      return nodes
    })

test('moves by keyboard and removes a country that left', async ({ page }) => {
  const errors = await open(page, 'timeline')
  const graph = page.getByRole('group', { name: 'Members of the European' })
  await showsTime(page, '2020')
  await expect.poll(() => countNodes(graph)).toBe(27)
  await slider(page).press('ArrowLeft')
  await showsTime(page, '2019')
  await expect.poll(() => countNodes(graph)).toBe(28)
  for (let decade = 0; decade < 7; decade++)
    await slider(page).press('PageDown')
  await showsTime(page, '1958')
  await expect.poll(() => countNodes(graph)).toBe(6)
  expect(errors).toEqual([])
})

test('plays from the first year and pauses', async ({ page }) => {
  const errors = await open(page, 'timeline')
  await showsTime(page, '2020')
  await button(page, 'Play').click()
  await showsTime(page, /^196\d$/)
  await button(page, 'Pause').click()
  const year = await slider(page).getAttribute('aria-valuetext')
  await page.waitForTimeout(600)
  await showsTime(page, year!)
  await expect(button(page, 'Play')).toBeVisible()
  expect(errors).toEqual([])
})

test('follows new messages at the end and keeps an earlier moment', async ({
  page
}) => {
  const errors = await open(page, 'live-timeline')
  const graph = page.getByRole('group', { name: 'Invented messages' })
  await expect.poll(() => countNodes(graph)).toBe(4)
  await button(page, 'Receive a message').click()
  await expect.poll(() => countNodes(graph)).toBe(5)
  await expect(slider(page)).toHaveValue('1')
  await slider(page).press('PageDown')
  await expect.poll(() => countNodes(graph)).toBe(4)
  await button(page, 'Receive a message').click()
  await expect(slider(page)).not.toHaveValue('1')
  await expect.poll(() => countNodes(graph)).toBe(4)
  expect(errors).toEqual([])
})

test('translates the timeline and moves it from other buttons', async ({
  page
}) => {
  const errors = await open(page, 'customize-timeline')
  const graph = page.getByRole('group', { name: 'Projektteam' })
  const state = page.getByLabel('Zustand')
  await expect(page.getByRole('group', { name: 'Zeitleiste' })).toBeVisible()
  await showsTime(page, '6.1.2025')
  await expect.poll(() => countNodes(graph)).toBe(3)
  // Ben is away after four weeks.
  for (let week = 0; week < 4; week++) await slider(page).press('ArrowRight')
  await expect(state).toHaveText('3.2.2025, steht')
  await expect.poll(() => countNodes(graph)).toBe(2)
  await button(page, 'Start').click()
  await expect(state).toContainText('läuft')
  await expect(state).toHaveText('28.4.2025, steht')
  await expect.poll(() => countNodes(graph)).toBe(4)
  await button(page, 'Zum Anfang').click()
  await expect(state).toHaveText('6.1.2025, steht')
  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'timeline-without-react')
  const graph = page.getByRole('group', { name: 'Server upgrade' })
  const state = page.getByLabel('Upgrade state')
  await expect(state).toHaveText('Step 1, paused')
  await expect.poll(() => countNodes(graph)).toBe(2)
  await button(page, 'Play or pause').click()
  await expect(state).toHaveText(/^Step [3-5], playing$/)
  await button(page, 'Play or pause').click()
  await expect(state).toHaveText(/^Step [3-6], paused$/)
  await button(page, 'Back to step 1').click()
  await expect(state).toHaveText('Step 1, paused')
  await button(page, 'Play slower').click()
  await button(page, 'Play the upgrade').click()
  await expect(state).toHaveText('Step 1, playing')
  expect(errors).toEqual([])
})
