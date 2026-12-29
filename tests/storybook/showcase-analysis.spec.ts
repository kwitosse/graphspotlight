import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })

async function open(page: Page, id: string) {
  await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
  const canvas = page.locator('.surface canvas').first()
  await expect(canvas).toBeVisible()
  // The first frame after the fit is the state the reader sees.
  let last = ''
  await expect
    .poll(async () => {
      const previous = last
      last = await picture()
      return last === previous
    })
    .toBe(true)
  function picture() {
    return canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  }
  return {
    status: page.locator('.example-stage p[role=status]'),
    slider: page.getByRole('slider'),
    picture,
    /** Clicks a point given in percent of the graph surface. */
    click: async (x: number, y: number) => {
      const { width, height } = (await canvas.boundingBox())!
      await canvas.click({
        position: { x: (width * x) / 100, y: (height * y) / 100 }
      })
    }
  }
}

test('the inner circle keeps the people with enough contacts', async ({
  page
}) => {
  const { status, slider, picture } = await open(
    page,
    'inner-circle--find-inner-circle'
  )
  const before = await picture()
  await slider.fill('4')
  await expect(status).toContainText('5 of 12 people stay')
  await expect.poll(picture).not.toBe(before)
})

test('an ingredient shows the group it belongs to', async ({ page }) => {
  const { status, click, picture } = await open(
    page,
    'communities--find-communities'
  )
  await expect(status).toHaveText('3 groups found in 15 dishes')
  const before = await picture()
  await click(72.7, 75.7)
  await expect(status).toContainText('Chili goes with')
  await expect(status).toContainText('Corn')
  await expect.poll(picture).not.toBe(before)
  await click(59.2, 35.7)
  await expect(status).toContainText('Rice goes with')
})

test('a lower cut splits the mammals', async ({ page }) => {
  const { status, slider, picture } = await open(
    page,
    'similarity-groups--group-by-similarity'
  )
  await expect(status).toContainText('4 groups')
  const before = await picture()
  await slider.fill('7.7')
  await expect(status).toContainText('Human, Chimp; Mouse; Cat, Lion, Dog, Fox')
  await expect.poll(picture).not.toBe(before)
})

test('a wider pipe moves the bottleneck', async ({ page }) => {
  const { status, click } = await open(page, 'bottleneck--find-bottleneck')
  await expect(status).toContainText('70 million litres')
  await click(79.5, 48.7)
  await expect(status).toContainText('90 million litres')
})

test('a switch takes its devices offline and backup cables help', async ({
  page
}) => {
  const { status, click } = await open(
    page,
    'single-points-of-failure--find-single-points'
  )
  await expect(status).toContainText('4 devices can take others offline')
  await click(63.2, 66.7)
  await expect(status).toHaveText(
    'Floor 2 is off. No internet for Design, Finance, Meeting'
  )
  await click(63.2, 66.7)
  await page.getByRole('checkbox').check()
  await expect(status).toContainText('3 devices can take others offline')
  await click(46.3, 46.2)
  await expect(status).toHaveText(
    'Main switch is off. Everyone else is still online.'
  )
})

test('a late delivery becomes critical', async ({ page }) => {
  const { status, slider, picture } = await open(
    page,
    'critical-tasks--find-critical-tasks'
  )
  await expect(status).toContainText('19 days')
  const before = await picture()
  await slider.fill('15')
  await expect(status).toContainText('ready after 23 days')
  await expect.poll(picture).not.toBe(before)
})

test('a result highlights the answers that lead to it', async ({ page }) => {
  const { status, click } = await open(page, 'decision-tree--explain-decision')
  await expect(status).toContainText('Water less')
  await click(58.2, 39.3)
  await expect(status).toHaveText(
    'Mist the leaves. Yellow leaves? No. Brown tips? Yes.'
  )
})

test('playback starts at the first year and the slider jumps', async ({
  page
}) => {
  const { status, slider } = await open(page, 'growth-over-time--replay-growth')
  await expect(status).toContainText('2020, 27 members')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(status).toContainText('1958, 6 members')
  await expect(status).toContainText('1973, 9 members')
  await slider.fill('5')
  await expect(status).toContainText('2004, 25 members')
  await expect(
    page.getByRole('button', { name: 'Play', exact: true })
  ).toBeVisible()
})

test('a closed road leads to another route', async ({ page }) => {
  const { status, click } = await open(page, 'closed-road--reroute-closed-road')
  await expect(status).toContainText('via Bregenz, Chur, Bellinzona')
  await click(33, 54)
  await expect(status).toContainText('via Innsbruck, Bolzano, Verona')
  await click(33, 54)
  await expect(status).toContainText('via Bregenz, Chur, Bellinzona')
})

test('payments form fewer paths when time and amount count', async ({
  page
}) => {
  const { status, picture } = await open(page, 'payment-trail--follow-payments')
  await expect(status).toContainText('3 paths')
  const before = await picture()
  await page.getByRole('radio', { name: 'In any order' }).check()
  await expect(status).toContainText('7 paths')
  await page.getByRole('radio', { name: 'With a similar amount' }).check()
  await expect(status).toContainText('1 path from')
  await expect(status).toContainText('via Kim, Noa')
  await expect.poll(picture).not.toBe(before)
})

test('the trace follows the goods in both directions', async ({ page }) => {
  const { status, slider, picture } = await open(
    page,
    'supply-trace--trace-supply'
  )
  const farms = await status.textContent()
  const before = await picture()
  await slider.fill('1')
  await expect(status).not.toHaveText(farms!)
  await page.getByRole('radio', { name: 'To the shops' }).check()
  await expect(status).toContainText('supplies')
  await expect.poll(picture).not.toBe(before)
})

test('the change view names who joined, left and moved', async ({ page }) => {
  const { status, picture } = await open(page, 'what-changed--compare-versions')
  await expect(status).toContainText('joined')
  await expect(status).toContainText('have a new manager')
  const before = await picture()
  await page.getByRole('radio', { name: 'Before' }).check()
  await expect(status).toContainText('before the change')
  await expect.poll(picture).not.toBe(before)
})

test('removing one import opens a loop', async ({ page }) => {
  const { status, click } = await open(
    page,
    'circular-imports--find-circular-imports'
  )
  await expect(status).toContainText('2 loops')
  await click(32.8, 34.8)
  await expect(status).not.toContainText('2 loops')
})

test('another person moves to the center', async ({ page }) => {
  const { status, click, picture } = await open(
    page,
    'steps-away--measure-steps'
  )
  await expect(status).toContainText('Maya has 4 friends')
  const before = await picture()
  await click(12.8, 47)
  await expect(status).toContainText('Jo has 2 friends')
  await expect.poll(picture).not.toBe(before)
})

test('the heat of late trains moves in the evening', async ({ page }) => {
  const { status, picture } = await open(page, 'late-trains--show-heat')
  await expect(status).toContainText('Northgate, 13 minutes')
  const morning = await picture()
  await page.getByRole('radio', { name: 'Evening' }).check()
  await expect(status).toContainText('Theater, 14 minutes')
  await expect.poll(picture).not.toBe(morning)
})

test('a product shows what its buyers bought too', async ({ page }) => {
  const { status, click, picture } = await open(
    page,
    'similar-products--find-similar-products'
  )
  await expect(status).toHaveText(
    'Most like Tent: Sleeping bag (100 %), Camp stove (67 %), Headlamp (50 %)'
  )
  const before = await picture()
  await click(57.9, 79)
  await expect(status).toContainText('Most like Yoga mat: Dumbbells (67 %)')
  await expect.poll(picture).not.toBe(before)
})

test('a missing border can be added or rejected', async ({ page }) => {
  const { status, picture } = await open(
    page,
    'missing-borders--find-missing-edges'
  )
  await expect(status).toHaveText(
    '29 borders in the data, 5 suggested, 0 rejected'
  )
  const before = await picture()
  await page.getByRole('button', { name: 'Add France and Germany' }).click()
  await expect(status).toContainText('30 borders in the data')
  await expect(
    page.getByRole('heading', { name: 'Is this border missing?' })
  ).toBeFocused()
  await expect.poll(picture).not.toBe(before)
  await page
    .getByRole('button', { name: /^Reject/ })
    .first()
    .click()
  await expect(status).toContainText('1 rejected')
})

test('cutting the widest links separates the offices', async ({ page }) => {
  const { status, picture } = await open(page, 'team-links--find-team-links')
  await expect(status).toHaveText('Most routes use the link Jon to Kim')
  const before = await picture()
  const cut = page.getByRole('button', { name: 'Cut the widest link' })
  for (let count = 0; count < 3; count += 1) await cut.click()
  await expect(status).toHaveText('3 separate groups after 3 cuts')
  await expect(cut).toBeDisabled()
  await expect.poll(picture).not.toBe(before)
})

test('the color shows important friends or closed circles', async ({
  page
}) => {
  const { status, picture } = await open(
    page,
    'well-connected--find-well-connected'
  )
  await expect(status).toHaveText(
    'Olga has 7 friends. Rank 7 of 16 by important friends'
  )
  const before = await picture()
  await page.getByRole('radio', { name: 'Friends know each other' }).check()
  await expect(status).toContainText('0 % of their pairs know each other')
  await expect.poll(picture).not.toBe(before)
})
