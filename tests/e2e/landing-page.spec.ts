import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as {
  examples: {
    id: string
    section: string
    features: string[]
    previewPath: string
  }[]
}

interface CanvasSummary {
  readonly width: number
  readonly height: number
  readonly clientWidth: number
  readonly clientHeight: number
  readonly differentSamples: number
}

test.describe('GraphSpotlight landing page', () => {
  test('loads the landing page and renders a nonblank hero graph', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/')

    await expect(page).toHaveTitle(/GraphSpotlight/)
    await expect(
      page.getByRole('heading', {
        name: 'Turn connected data into a graph you can explore.'
      })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Explore dependencies' })
    ).toBeVisible()
    await expect(page.locator('#hero-graph')).toHaveAttribute(
      'data-ready',
      'true'
    )
    await expectNonBlankHeroCanvas(page)
    const topics = page.locator('.capabilities li')
    await expect(topics).toHaveCount(8)
    for (const link of await topics.getByRole('link').all()) {
      const response = await page.request.get(
        await link.evaluate((anchor: HTMLAnchorElement) => anchor.href)
      )
      expect(response.ok()).toBe(true)
      await response.dispose()
    }
    expect(runtimeErrors).toEqual([])
  })

  test('keeps primary landing content visible on mobile', async ({ page }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')

    await expect(
      page.getByRole('link', { name: 'GraphSpotlight home' })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Build your first graph' })
    ).toBeVisible()
    await expect(page.locator('#hero-graph')).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Quickstarts' }).getByRole('link')
    ).toHaveText(['TypeScript', 'React', 'Vue', 'Svelte and Angular'])
    for (const width of [320, 390, 720]) {
      await page.setViewportSize({ width, height: 844 })
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        )
        .toBe(true)
    }
    expect(runtimeErrors).toEqual([])
  })

  test('copies the install command', async ({ browser, browserName }, info) => {
    const context = await browser.newContext({
      permissions: clipboardPermissions(browserName)
    })
    await recordClipboardWrites(context)
    const page = await context.newPage()
    try {
      await page.goto(new URL('/', info.project.use.baseURL).href)
      const button = page.locator('#install-copy')
      await button.click()
      await expect
        .poll(() => readClipboard(page, browserName))
        .toBe('npm install @graphspotlight/react @graphspotlight/layouts')
      await expect(button).toContainText('Copied')
    } finally {
      await context.close()
    }
  })

  test('each featured graph opens its matching live example', async ({
    page
  }) => {
    await page.goto('/')
    const showcase = page.getByRole('region', {
      name: 'Built with GraphSpotlight'
    })
    for (const [label, id] of [
      ['Explore dependencies', 'react-explorer'],
      ['Map infrastructure', 'vanilla-geographic-infrastructure'],
      ['Reroute a trip', 'vanilla-what-if']
    ]) {
      const entry = manifest.examples.find((example) => example.id === id)!
      const link = showcase.getByRole('link', { name: label })
      await expect(link).toHaveAttribute(
        'href',
        entry.previewPath.replace('../', './')
      )
      const image = link.locator('img')
      await image.scrollIntoViewIfNeeded()
      await image.evaluate((img: HTMLImageElement) => img.decode())
      const response = await page.request.get(
        new URL(entry.previewPath, new URL('/gallery/', page.url())).href
      )
      expect(response.ok(), entry.previewPath).toBe(true)
      await response.dispose()
    }
  })

  test('filters the manifest-driven example catalog', async ({ page }) => {
    await page.goto('/gallery/')

    const search = page.getByRole('searchbox', { name: 'Search examples' })
    await search.fill('image export')

    const imageExportIds = manifest.examples
      .filter((example) => example.features.includes('image-export'))
      .map(({ id }) => id)
      .sort()
    await expect(page.locator('#examples-result-count')).toHaveText(
      `${imageExportIds.length} ${imageExportIds.length === 1 ? 'example' : 'examples'}`
    )
    expect(
      await page
        .locator('[data-example-id]')
        .evaluateAll((cards) =>
          cards.map((card) => card.getAttribute('data-example-id')).sort()
        )
    ).toEqual(imageExportIds)
    await expect(
      page.locator('[data-example-id="vanilla-image-export"]')
    ).toBeVisible()
    await expect(page.locator('[data-example-id="vanilla-basic"]')).toHaveCount(
      0
    )

    await search.fill('')
    await page.getByRole('button', { name: 'React', exact: true }).click()
    const reactIds = manifest.examples
      .filter((example) => example.section === 'react')
      .map((example) => example.id)
      .sort()
    await expect(page.locator('#examples-result-count')).toHaveText(
      `${reactIds.length} examples`
    )
    expect(
      await page
        .locator('[data-example-id]')
        .evaluateAll((cards) =>
          cards.map((card) => card.getAttribute('data-example-id')).sort()
        )
    ).toEqual(reactIds)
    await expect(
      page.locator('[data-example-id="react-explorer"]')
    ).toBeVisible()
    await expect(
      page.locator('[data-example-id="vanilla-interaction"]')
    ).toHaveCount(0)
  })
})

function watchRuntimeErrors(page: Page): string[] {
  const errors: string[] = []

  page.on('pageerror', (error) => {
    errors.push(error.message)
  })

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })

  return errors
}

async function expectNonBlankHeroCanvas(page: Page): Promise<void> {
  const canvas = page.locator(
    '#hero-graph canvas[data-graphora-renderer="canvas-2d"]'
  )
  await expect(canvas).toBeVisible()

  // `data-ready` follows the layout; the first frame can land a few
  // animation frames later (WebKit schedules it noticeably later than
  // Chromium), so wait for drawn pixels instead of reading once.
  // A resize between frames clears the bitmap until the next frame, so judge
  // one consistent reading instead of a second read after the poll.
  await expect
    .poll(
      async () => {
        const summary = await canvas.evaluate(readCanvasSummary)
        return (
          summary.width > 0 &&
          summary.height > 0 &&
          summary.clientWidth > 0 &&
          summary.clientHeight > 0 &&
          summary.differentSamples > 20
        )
      },
      {
        message:
          'expected the GraphSpotlight landing hero canvas to contain drawing pixels'
      }
    )
    .toBe(true)
}

function readCanvasSummary(canvas: HTMLCanvasElement): CanvasSummary {
  const context = canvas.getContext('2d')

  if (context === null || canvas.width === 0 || canvas.height === 0) {
    return {
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
      differentSamples: 0
    }
  }

  const data = context.getImageData(0, 0, canvas.width, canvas.height).data
  const background = {
    red: data[0] ?? 0,
    green: data[1] ?? 0,
    blue: data[2] ?? 0,
    alpha: data[3] ?? 0
  }
  const step = Math.max(
    4,
    Math.floor(Math.min(canvas.width, canvas.height) / 80)
  )
  let differentSamples = 0

  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const index = (y * canvas.width + x) * 4
      const red = data[index] ?? 0
      const green = data[index + 1] ?? 0
      const blue = data[index + 2] ?? 0
      const alpha = data[index + 3] ?? 0

      if (
        Math.abs(red - background.red) > 8 ||
        Math.abs(green - background.green) > 8 ||
        Math.abs(blue - background.blue) > 8 ||
        Math.abs(alpha - background.alpha) > 8
      ) {
        differentSamples += 1
      }
    }
  }

  return {
    width: canvas.width,
    height: canvas.height,
    clientWidth: canvas.clientWidth,
    clientHeight: canvas.clientHeight,
    differentSamples
  }
}
