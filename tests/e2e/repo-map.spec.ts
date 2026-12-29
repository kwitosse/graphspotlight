import { expect, test, type Page } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const path = '/react/repo-map/'
const files: Record<string, string> = {
  'src/index.ts': "export * from './store'\n",
  'src/store.ts': "import { check } from './check'\n",
  'src/check.ts': "import { store } from './store'\n",
  'src/check.test.ts': "import './check'\n",
  'README.md': '# Shop\n'
}

/** Answers for GitHub, so that the test needs no network. */
async function fakeGitHub(page: Page, content = files) {
  const requests: string[] = []
  const headers = { 'access-control-allow-origin': '*' }
  await page.route('https://api.github.com/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    requests.push(pathname)
    if (!pathname.startsWith('/repos/acme/shop/'))
      return route.fulfill({ status: 404, headers, json: {} })
    if (pathname.includes('/commits/'))
      return route.fulfill({ headers, body: 'c0ffee' })
    return route.fulfill({
      headers,
      json: {
        truncated: false,
        tree: Object.entries(content).map(([path, text]) => ({
          path,
          type: 'blob',
          size: text.length
        }))
      }
    })
  })
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    requests.push(pathname)
    const text = content[pathname.replace('/acme/shop/c0ffee/', '')]
    return route.fulfill({
      status: text === undefined ? 404 : 200,
      headers,
      body: text ?? ''
    })
  })
  return requests
}
const detailsOf = (page: Page) => page.getByRole('region', { name: 'Details' })

test('shows a saved map first, then a repository from GitHub', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const requests = await fakeGitHub(page)
  await page.goto(path)
  const details = detailsOf(page)
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'kwitosse/graphspotlight'
  )
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  expect(requests).toEqual([])

  const search = page.getByRole('combobox', { name: 'GitHub repository' })
  await search.fill('https://github.com/acme/shop')
  await search.press('Enter')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'acme/shop'
  )
  await expect(details).toContainText('Without 1 test file.')
  await expect(page).toHaveURL(/#repo=acme\/shop$/)
  expect(requests.filter((url) => url.startsWith('/repos/'))).toHaveLength(2)

  await details.getByRole('button', { name: /Import cycle/ }).click()
  await expect(details.locator('.way')).toContainText('store.ts')
  await details.locator('.weights button', { hasText: 'store.ts' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'store.ts'
  )
  await expect(details).toContainText('2 files could notice')
  await expect(page).toHaveURL(/show=src\/store\.ts$/)
  await expect(
    details.getByRole('link', { name: 'Open on GitHub' })
  ).toHaveAttribute(
    'href',
    'https://github.com/acme/shop/blob/c0ffee/src/store.ts'
  )

  await page.goBack()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'kwitosse/graphspotlight'
  )
  expect(errors).toEqual([])
})

test('opens a shared link and shares it again', async ({
  page,
  context,
  browserName
}) => {
  await recordClipboardWrites(context)
  await context.grantPermissions(clipboardPermissions(browserName))
  await fakeGitHub(page)
  await page.goto(`${path}#repo=acme/shop&show=src/check.ts`)
  await expect(detailsOf(page).getByRole('heading', { level: 2 })).toHaveText(
    'check.ts'
  )
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share this map' })
  await expect(dialog.getByLabel('Link')).toHaveValue(/show=src\/check\.ts$/)
  await dialog.getByRole('button', { name: 'Copy Badge' }).click()
  await expect(
    dialog.getByRole('button', { name: 'Copied Badge' })
  ).toBeVisible()
  const badge = await readClipboard(page, browserName)
  expect(badge).toContain('[![Map of acme/shop](')
  expect(badge).not.toContain('show=')
  await expect
    .poll(() =>
      dialog
        .getByRole('img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0)
})

test('stops at a file that is made to keep it busy', async ({ page }) => {
  await page.clock.install()
  await fakeGitHub(page, {
    ...files,
    'src/busy.ts': `import${' '.repeat(390_000)}x`
  })
  await page.goto(path)
  const search = page.getByRole('combobox', { name: 'GitHub repository' })
  await search.fill('acme/shop')
  await search.press('Enter')
  // The page keeps answering, and gives up after 20 seconds.
  await expect(async () => {
    await page.clock.fastForward(20_000)
    await expect(page.getByRole('alert')).toContainText('takes too long', {
      timeout: 500
    })
  }).toPass()
})

test('explains a missing repository and a wrong name', async ({ page }) => {
  await fakeGitHub(page)
  await page.goto(path)
  const search = page.getByRole('combobox', { name: 'GitHub repository' })
  await search.fill('nonsense')
  await search.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Type a repository')
  await search.fill('acme/gone')
  await search.press('Enter')
  await expect(page.getByRole('alert')).toContainText(
    'GitHub shows no public repository or branch for acme/gone.'
  )
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('finds a file and works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  const details = detailsOf(page)
  await details
    .getByRole('searchbox', { name: 'Find a file' })
    .fill('waterpipe')
  await details.getByRole('button', { name: 'waterpipe.ts' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'waterpipe.ts'
  )
  const [overflow, stage] = await page.evaluate(() => [
    document.documentElement.scrollWidth - innerWidth,
    document.querySelector('.stage')!.getBoundingClientRect().height
  ])
  expect(overflow).toBe(0)
  expect(stage).toBeGreaterThan(300)
})

test('a drag that starts on a file moves the whole map', async ({ page }) => {
  await fakeGitHub(page)
  await page.goto(`${path}#repo=acme/shop`)
  await expect(detailsOf(page).getByRole('heading', { level: 2 })).toHaveText(
    'acme/shop'
  )
  const stage = (await page.locator('.graph').boundingBox())!
  const middle = {
    x: stage.x + stage.width / 2,
    y: stage.y + stage.height / 2
  }
  const tooltip = page.getByRole('tooltip')
  const canvasCursor = () =>
    page
      .locator('.graph')
      .evaluate((graph) =>
        [graph, ...graph.querySelectorAll<HTMLElement>('*')].some(
          (element) => getComputedStyle(element).cursor === 'pointer'
        )
      )
  const files: { x: number; y: number }[] = []
  for (let y = middle.y - 48; y <= middle.y + 48; y += 12)
    for (let x = middle.x - 48; x <= middle.x + 48; x += 12) {
      await page.mouse.move(x, y)
      if (await canvasCursor()) files.push({ x, y })
    }
  // The first one is in the upper file, the last one in the lower file.
  const upper = files.at(0)!
  const lower = files.at(-1)!
  await page.mouse.move(lower.x, lower.y)
  await expect(tooltip).toContainText('.ts')
  const name = (await tooltip.innerText()).split('\n')[0]!

  await page.mouse.move(upper.x, upper.y)
  await expect(tooltip).not.toContainText(name)
  await page.mouse.down()
  await page.mouse.move(upper.x + 90, upper.y + 60, { steps: 5 })
  await page.mouse.up()
  await page.mouse.move(lower.x + 90, lower.y + 60, { steps: 3 })
  await expect(tooltip).toContainText(name)
})
