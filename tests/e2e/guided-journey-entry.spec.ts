import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as { examples: { id: string; previewPath: string }[] }
const journey = manifest.examples.find(
  (example) => example.id === 'vanilla-dependency-flow'
)!
const journeyPath = '/' + journey.previewPath.slice(3)
const linkName = 'Open the sample investigation journey'

async function keyboardOpen(page: Page, link: Locator) {
  await expect(link).toBeVisible()
  for (let index = 0; index < 30; index++) {
    await page.keyboard.press('Tab')
    if (await link.evaluate((node) => node === document.activeElement)) break
  }
  await expect(link).toBeFocused()
  await expect(link).toBeInViewport()
  const bounds = await link.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width
  )
  // A gallery card is one large link, so the card carries the focus outline.
  const outline = await link.evaluate((node) => {
    const style = getComputedStyle(node.closest('article') ?? node)
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle }
  })
  expect(outline.width).toBeGreaterThan(0)
  expect(outline.style).not.toBe('none')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: test
      .info()
      .outputPath(
        `focused-entry-${new URL(page.url()).pathname.replaceAll('/', '_')}-${await link.getAttribute('href').then((href) => href!.replaceAll('/', '_'))}.png`
      )
  })
  await page.keyboard.press('Enter')
}

interface JourneyState {
  phase: string
  sourceNodeIds: string[]
  viewport: { center: { x: number; y: number }; zoom: number }
  groups: { collapsedGroupIds: string[] }
  selectedNodeIds: string[]
  bookmark: {
    camera: JourneyState['viewport']
    grouping: JourneyState['groups']
    interaction: { selectedNodeIds: string[] }
  } | null
}
async function state(page: Page): Promise<JourneyState> {
  return JSON.parse(
    (await page.locator('#evidence').getAttribute('data-state'))!
  )
}

for (const width of [1440, 390, 320]) {
  test(`visible sample journey entries and real restore at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/gallery/?q=dependency+flow&section=vanilla#examples')
    const card = page.locator('[data-example-id="vanilla-dependency-flow"]')
    const openCard = card.getByRole('link', { name: /^Open example:/ })
    await expect(openCard).toHaveAttribute('href', journey.previewPath)
    await keyboardOpen(page, openCard)
    await expect(page).toHaveURL((url) => url.pathname === journeyPath)
    await expect(
      page.getByRole('heading', { name: 'Load neighbors and find cycles' })
    ).toBeVisible()

    await page.goto('/')
    await keyboardOpen(
      page,
      page.getByRole('link', { name: 'Browse examples', exact: true })
    )
    await expect(page).toHaveURL(/\/gallery\/#examples$/)
    await page.goto('/gallery/')
    await keyboardOpen(
      page,
      page.getByRole('link', { name: 'Trace a request from shop to payment' })
    )
    await expect(page).toHaveURL(/\/react\/explorer\/index.html$/)
    const next = page.getByRole('region', { name: 'Continue exploring' })
    await expect(next).toContainText('its own SAMPLE dataset')
    const explorerLink = next.getByRole('link', { name: linkName, exact: true })
    await expect(explorerLink).toHaveAttribute(
      'href',
      `../${journey.previewPath}`
    )
    await keyboardOpen(page, explorerLink)
    await expect(page).toHaveURL((url) => url.pathname === journeyPath)
    await expect(page.locator('#evidence')).toHaveAttribute(
      'data-state',
      /sourceNodeIds/
    )
    const search = page.getByRole('searchbox', {
      name: 'Search services and connections',
      exact: true
    })
    await search.fill('API gateway')
    const gateway = page.locator(
      '#source-items [data-graphora-item="node:gateway"]'
    )
    await gateway.getByRole('button').click()
    await gateway.getByRole('checkbox').check()
    await page
      .getByRole('button', { name: 'Load more neighbors', exact: true })
      .click()
    await expect.poll(async () => (await state(page)).phase).toBe('success')
    expect((await state(page)).sourceNodeIds).toContain('orders')
    await search.fill('')
    await page
      .getByRole('button', { name: 'Group by teams', exact: true })
      .click()
    await page.getByRole('button', { name: 'Save view', exact: true }).click()
    await expect
      .poll(async () => (await state(page)).bookmark !== null)
      .toBe(true)
    const saved = (await state(page)).bookmark!
    await page
      .getByRole('button', { name: 'Show overview', exact: true })
      .click()
    await expect.poll(async () => (await state(page)).viewport.zoom).toBe(0.35)
    await page
      .getByRole('button', { name: 'Restore saved view', exact: true })
      .click()
    await expect
      .poll(async () => (await state(page)).viewport.center)
      .toEqual(saved.camera.center)
    expect((await state(page)).viewport.zoom).toBe(saved.camera.zoom)
    expect((await state(page)).groups).toEqual(saved.grouping)
    expect((await state(page)).selectedNodeIds).toEqual(
      saved.interaction.selectedNodeIds
    )
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    expect(errors).toEqual([])
  })
}
