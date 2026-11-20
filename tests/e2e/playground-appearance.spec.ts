import { expect, test, type Page } from '@playwright/test'

const key = 'graphora:appearance:v1'
async function ready(page: Page) {
  await page.goto('/vanilla/csv-import/')
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
}
const appearance = (page: Page) =>
  page.getByRole('combobox', { name: 'Appearance', exact: true })
const scheme = (page: Page, value: string) =>
  expect(page.locator('html')).toHaveAttribute('data-graphora-theme', value)

test('first content uses system preference; explicit choice survives reload and System follows OS', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  // Observe at the first body insertion, before the application module runs.
  await page.addInitScript(() => {
    new MutationObserver((_records, observer) => {
      if (!document.body) return
      ;(
        window as unknown as { firstAppearance: string | undefined }
      ).firstAppearance = document.documentElement.dataset.graphoraTheme
      observer.disconnect()
    }).observe(document, { childList: true, subtree: true })
  })
  await ready(page)
  expect(
    await page.evaluate(
      () => (window as unknown as { firstAppearance: string }).firstAppearance
    )
  ).toBe('dark')
  await scheme(page, 'dark')
  await appearance(page).selectOption('light')
  await page.reload()
  expect(
    await page.evaluate(
      () => (window as unknown as { firstAppearance: string }).firstAppearance
    )
  ).toBe('light')
  await expect(appearance(page)).toHaveValue('light')
  await scheme(page, 'light')
  await page.emulateMedia({ colorScheme: 'light' })
  await appearance(page).selectOption('dark')
  await scheme(page, 'dark')
  await appearance(page).selectOption('system')
  await scheme(page, 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await scheme(page, 'dark')
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
    'system'
  )
})

for (const mode of ['malformed', 'denied'] as const) {
  test(`${mode} storage keeps appearance and import usable`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(
      ({ key, mode }) => {
        if (mode === 'denied')
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('Denied', 'SecurityError')
            }
          })
        else localStorage.setItem(key, '{bad}')
      },
      { key, mode }
    )
    await ready(page)
    await scheme(page, 'dark')
    await appearance(page).selectOption('light')
    await scheme(page, 'light')
    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(page.locator('#status')).toHaveText(
      'Imported 3 nodes and 2 edges.'
    )
    await scheme(page, 'light')
  })
}

test('appearance repaints the graph and retains recipe, camera and worker lifecycle even during processing and errors', async ({
  page
}) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    const stats = { created: 0, terminated: 0 }
    Object.assign(window, { appearanceWorkerStats: stats })
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        stats.created++
      }
      terminate() {
        stats.terminated++
        super.terminate()
      }
    }
  })
  await ready(page)
  await page.locator('#theme').selectOption('teal')
  const canvas = page.locator('#graph canvas')
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -120)
  await page.waitForTimeout(100)
  const canvasPixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const snapshot = () =>
    page.evaluate(() => ({
      graph: document
        .querySelector('#graph')!
        .outerHTML.replace(/<canvas[\s\S]*?<\/canvas>/, ''),
      recipe: (document.querySelector('#recipe') as HTMLTextAreaElement).value,
      nodes: (document.querySelector('#nodes') as HTMLTextAreaElement).value,
      mapping: (document.querySelector('#node-id') as HTMLSelectElement).value,
      workers: {
        ...(window as unknown as { appearanceWorkerStats: object })
          .appearanceWorkerStats
      }
    }))
  const before = await snapshot()
  const initialPixels = await canvasPixels()
  await appearance(page).selectOption('dark')
  await expect.poll(canvasPixels).not.toBe(initialPixels)
  expect(await snapshot()).toEqual(before)
  await appearance(page).selectOption('light')
  await expect.poll(canvasPixels).toBe(initialPixels)
  expect(await snapshot()).toEqual(before)
  expect(
    JSON.parse(
      await (async () => {
        const pending = page.waitForEvent('download')
        await page.locator('#download-config').click()
        const file = await pending
        return (await import('node:fs/promises')).readFile(
          (await file.path())!,
          'utf8'
        )
      })()
    )
  ).toEqual({
    version: 1,
    layout: 'circle',
    theme: 'teal',
    nodeRadius: 18,
    showLabels: true
  })
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  await page.route(
    '**/import-worker-*.js',
    async (route) => {
      await held
      await route.continue().catch(() => {})
    },
    { times: 1 }
  )
  await page.locator('#import').click()
  await expect(page.locator('#status')).toHaveText('Processing locally…')
  const active = await snapshot()
  await appearance(page).selectOption('dark')
  expect(await snapshot()).toEqual(active)
  await expect(page.locator('#cancel')).toBeEnabled()
  await page.locator('#cancel').click()
  release()
  await expect(page.locator('#status')).toContainText('Processing cancelled')
  const cancelled = await snapshot()
  await appearance(page).selectOption('light')
  expect(await snapshot()).toEqual(cancelled)
  await page.locator('#nodes').fill('id,label\nx,X\nx,Duplicate')
  await page.locator('#import').click()
  await expect(page.locator('#issues')).toContainText(/duplicate/i)
  const failed = await snapshot()
  await appearance(page).selectOption('dark')
  expect(await snapshot()).toEqual(failed)
  await expect(page.locator('#download-graph')).toBeEnabled()
})
