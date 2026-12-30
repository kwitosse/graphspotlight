import { expect, test } from '@playwright/test'

test.describe('touch navigation', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })

  test('the overview demo opens when tapped in the middle of its picture', async ({
    page
  }) => {
    await page.goto('/docs/')
    await page.locator('.starter-preview').getByRole('img').tap()
    await expect(page).toHaveURL('/vanilla/quick-start/index.html')
    await expect(page.locator('canvas').first()).toBeVisible()
  })

  test('mobile Docs menu groups tasks and marks the page reached by touch', async ({
    page
  }) => {
    await page.goto('/docs/')
    await page
      .locator('.docs-index')
      .getByRole('link', { name: 'Overview', exact: true })
      .tap()
    const menu = page.getByRole('button', { name: 'Docs menu', exact: true })
    const sidebar = page.locator('#VPSidebarNav')
    await expect(sidebar).toBeHidden()
    await menu.tap()

    await expect(
      sidebar.locator('.item[role="button"] .caret:is([role], [tabindex])')
    ).toHaveCount(0)
    const sections = sidebar.getByRole('button')
    await expect(sections).toHaveText([
      'Getting started',
      'Graph data',
      'Nodes and edges',
      'Layouts',
      'Groups',
      'Interaction and filtering',
      'Analysis',
      'Editing, import and export',
      'Maps and 3D',
      'Frameworks and performance',
      'Recipes',
      'Troubleshooting and support',
      'API reference'
    ])
    await expect(sidebar.getByRole('link')).toHaveText([
      'Overview',
      'Installation',
      'TypeScript quickstart',
      'Without a build step',
      'React quickstart',
      'Vue quickstart',
      'Svelte quickstart',
      'Angular quickstart',
      'Next.js',
      'Nuxt',
      'SvelteKit',
      'Astro',
      'Python and Jupyter',
      'Playground',
      'Templates',
      'Common tasks',
      'Test a component',
      'Explore step by step',
      'Map your records in TypeScript',
      'Map your records in React',
      'Move from another library',
      'How it works',
      'Examples',
      'Compare',
      'Benchmarks',
      'Project status',
      'Questions companies ask',
      'Roadmap',
      'Contributing'
    ])
    await expect(sidebar.locator('[aria-current="page"]')).toHaveText(
      'Overview'
    )

    const styling = sidebar.getByRole('button', { name: 'Nodes and edges' })
    await expect(styling).toHaveAttribute('aria-expanded', 'false')
    await styling.tap()
    await expect(styling).toHaveAttribute('aria-expanded', 'true')
    const guide = sidebar.getByRole('link', { name: 'Style from data' })
    await guide.tap()
    await expect(page).toHaveURL(/\/docs\/guides\/styling\.html$/)
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await menu.tap()
    await expect(guide).toHaveAttribute('aria-current', 'page')
    await expect(guide).toBeInViewport()
  })
})

test('the start page lists every page of the docs menu in the same order', async ({
  page
}) => {
  const pages = (links: Element[]) =>
    links.map((link) => [
      link.textContent!.trim(),
      new URL((link as HTMLAnchorElement).href).pathname
    ])
  await page.goto('/docs/getting-started/')
  const menu = await page.locator('#VPSidebarNav a[href]').evaluateAll(pages)
  expect(menu.length).toBeGreaterThan(100)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/docs/')
  const index = page.locator('.docs-index')
  await expect
    .poll(() => index.locator('li a').evaluateAll(pages))
    .toEqual(menu)
  // Phones show the first pages of an area until the reader asks for the rest.
  const guide = index.getByRole('link', { name: 'Edge routing', exact: true })
  await expect(guide).toBeHidden()
  const more = index.getByRole('button', {
    name: /^Show all 16 pages.*Nodes and edges$/
  })
  await more.click()
  await expect(
    index.getByRole('button', { name: /^Show fewer pages.*Nodes and edges$/ })
  ).toHaveAttribute('aria-expanded', 'true')
  await guide.click()
  await expect(page).toHaveURL('/docs/concepts/obstacle-routing.html')
})

test('keyboard can open, traverse and close the narrow Docs menu', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await page.goto('/docs/support-reproduction.html')
  const menu = page.getByRole('button', { name: 'Docs menu', exact: true })
  const sidebar = page.locator('#VPSidebarNav')
  const last = sidebar.getByRole('link', { name: 'Contributing' })
  const start = sidebar.getByRole('button', { name: 'Getting started' })
  const style = sidebar.getByRole('button', { name: 'Nodes and edges' })

  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  const active = sidebar.getByRole('link', { name: 'Reproduce a problem' })
  await expect(active).toHaveAttribute('aria-current', 'page')
  await expect(active).toBeInViewport()

  await page.keyboard.press('Tab')
  await expect(start).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(start).toBeFocused()
  await page.keyboard.press('Space')
  await expect(start).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Tab')
  await expect(
    sidebar.getByRole('button', { name: 'Graph data' })
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(style).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(style).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(
    sidebar.getByRole('link', { name: 'Style from data' })
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sidebar).toBeHidden()
  await expect(menu).toBeFocused()
})

test('every sidebar link resolves directly and TypeDoc opens exact signatures', async ({
  page,
  request
}) => {
  await page.goto('/docs/getting-started/')
  const sidebar = page.locator('#VPSidebarNav')
  const hrefs = await sidebar
    .locator('a[href]')
    .evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).href)
    )
  expect(hrefs.length).toBeGreaterThan(40)
  expect(new Set(hrefs).size).toBe(hrefs.length)
  for (const href of hrefs) {
    const response = await request.get(href, { maxRedirects: 0 })
    expect(response.status(), href).toBe(200)
    await response.dispose()
  }

  await sidebar.getByRole('button', { name: 'API reference' }).click()
  await expect(
    sidebar.getByRole('link', { name: 'Find an API by task' })
  ).toHaveAttribute('href', '/docs/api/tasks.html')
  await sidebar.getByRole('link', { name: 'All API symbols' }).click()
  await expect(page).toHaveURL(/\/docs\/api\/reference\/index\.html$/)
  await page
    .locator('.col-content')
    .getByRole('link', {
      name: '@graphspotlight/engine',
      exact: true
    })
    .first()
    .click()
  await page
    .getByRole('link', { name: 'createSavedViewHistory', exact: true })
    .first()
    .click()
  await expect(page).toHaveURL(
    /\/docs\/api\/reference\/functions\/.*\.createSavedViewHistory\.html$/
  )
  await expect(page.locator('#createsavedviewhistory')).toBeVisible()
  await page.goBack()
  await page.goBack()
  await page.goBack()
  await expect(sidebar.locator('[aria-current="page"]')).toHaveText('Overview')
})
