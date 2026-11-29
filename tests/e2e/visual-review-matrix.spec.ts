import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

interface Scene {
  readonly id: string
  readonly path: string
  readonly settle: (page: Page) => Promise<void>
}

const scenes: readonly Scene[] = [
  {
    id: 'original-positions-after-expand',
    path: '/vanilla/expand-collapse/',
    async settle(page) {
      const backend = page.getByRole('button', { name: 'Backend' })
      await expect(backend).toHaveAttribute('aria-expanded', 'false')
      const graph = page.locator('#graph')
      const before = await graph.getAttribute('data-positions')
      await backend.focus()
      await page.keyboard.press('Enter')
      await expect(backend).toHaveAttribute('aria-expanded', 'true')
      const after = await graph.getAttribute('data-positions')
      const expanded = JSON.parse(after!)
      expect(expanded.gateway).toEqual({ x: -75, y: -113 })
      expect(expanded.docs).toEqual(JSON.parse(before!).docs)
    }
  },
  {
    id: 'dense-directed-labels',
    path: '/vanilla/visual-recipes/',
    async settle(page) {
      await page.getByLabel('Recipe').selectOption('dependencies')
      await page.getByLabel('Scene').selectOption('dense')
      await expect(page.locator('#encoding')).toContainText(
        'Arrowheads point to dependencies'
      )
    }
  },
  {
    id: 'long-label-with-source-details',
    path: '/vanilla/visual-recipes/',
    async settle(page) {
      await page.getByLabel('Recipe').selectOption('cards')
      await page.getByLabel('Scene').selectOption('long')
      await page.getByText('Service data', { exact: true }).click()
      await page.getByLabel('Read a service').selectOption('service-3')
      await expect(page.locator('#service-data')).toContainText(
        'Order fulfillment and reconciliation'
      )
    }
  },
  {
    id: 'expanded-html-card-with-draft',
    path: '/react/html-nodes/',
    async settle(page) {
      const note = page.getByRole('textbox', { name: 'api note' })
      await note.fill('Inspection draft')
      const card = page.locator('.node-card').filter({ has: note })
      await card.getByRole('button', { name: 'Details' }).click()
      await expect(card.locator('.graphora-node-card__details')).toBeVisible()
      await expect(note).toHaveValue('Inspection draft')
    }
  },
  {
    id: 'dashed-relationship-and-export-preview',
    path: '/vanilla/image-export/',
    async settle(page) {
      await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
      await page
        .getByRole('button', { name: 'Dashed relationships + markers' })
        .click()
      await page.getByRole('button', { name: 'Export standalone SVG' }).click()
      const preview = page.locator('#exported-image')
      await expect(preview).toHaveAttribute('src', /^data:image\/svg\+xml/)
      const svgWidth = await preview.evaluate(
        async (image: HTMLImageElement) => {
          await image.decode()
          return image.naturalWidth
        }
      )
      expect(svgWidth).toBeGreaterThan(0)
      await page
        .getByRole('button', { name: 'Export PNG', exact: true })
        .click()
      await expect(preview).toHaveAttribute('src', /^data:image\/png/)
      const pngWidth = await preview.evaluate(
        async (image: HTMLImageElement) => {
          await image.decode()
          return image.naturalWidth
        }
      )
      expect(pngWidth).toBeGreaterThan(0)
    }
  }
]

const profiles = [
  { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }
] as const

for (const { viewport, deviceScaleFactor } of profiles) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${viewport.width}px, DPR ${deviceScaleFactor}, ${colorScheme}`, () => {
      test.use({
        viewport,
        deviceScaleFactor,
        colorScheme,
        reducedMotion: 'reduce',
        locale: 'en-US',
        timezoneId: 'Etc/UTC'
      })
      for (const scene of scenes) {
        test(scene.id, async ({ page, browser }, testInfo) => {
          const errors: string[] = []
          page.on('pageerror', (error) => errors.push(error.message))
          await page.goto(scene.path)
          await scene.settle(page)
          const canvas = page.locator('#graph canvas').first()
          await expect(canvas).toBeVisible()
          await page.evaluate(async () => {
            await document.fonts.ready
            window.scrollTo(0, 0)
            await new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve())
              )
            )
          })
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth)
          ).toBeLessThanOrEqual(viewport.width)
          expect(errors).toEqual([])
          const bitmap = await page.screenshot({
            fullPage: true,
            animations: 'disabled',
            caret: 'hide',
            path: testInfo.outputPath('settled.png')
          })
          await testInfo.attach('settled visual state', {
            body: bitmap,
            contentType: 'image/png'
          })
          const geometry = await canvas.evaluate(
            (element: HTMLCanvasElement) => ({
              backing: [element.width, element.height],
              theme: document.documentElement.dataset.graphoraTheme ?? 'light',
              css: [element.clientWidth, element.clientHeight]
            })
          )
          await testInfo.attach('capture metadata', {
            body: JSON.stringify(
              {
                scene: scene.id,
                path: scene.path,
                browser: browser.version(),
                viewport,
                deviceScaleFactor,
                colorScheme,
                ...geometry,
                sha256: createHash('sha256').update(bitmap).digest('hex')
              },
              null,
              2
            ),
            contentType: 'application/json'
          })
        })
      }
    })
  }
}
