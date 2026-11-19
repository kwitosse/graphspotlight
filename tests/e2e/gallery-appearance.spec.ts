import { expect, test, type Page } from '@playwright/test'

const key = 'graphora:gallery:appearance:v1'
const evidence = process.env.GRAPHORA_APPEARANCE_EVIDENCE
async function open(page: Page) {
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
}
async function paint(page: Page, retained?: Record<string, number[]>) {
  return page
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement, references) => {
      const ctx = canvas.getContext('2d')!
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const palette: Record<string, number[]> = {}
      let retainedFills = true
      for (const color of ['49,44,133', '22,163,74']) {
        const matches = (i: number) =>
          `${data[i]},${data[i + 1]},${data[i + 2]}` === color
        if (references) {
          retainedFills &&= references[color].every(matches)
          palette[color] = references[color]
        } else {
          const points: number[] = []
          // Sample solid interiors, excluding antialiasing at appearance-dependent outlines.
          for (let y = 3; y < canvas.height - 3; y++)
            for (let x = 3; x < canvas.width - 3; x++) {
              const i = (y * canvas.width + x) * 4
              if (
                matches(i) &&
                [-3, 0, 3].every((dy) =>
                  [-3, 0, 3].every((dx) =>
                    matches(i + (dy * canvas.width + dx) * 4)
                  )
                )
              )
                points.push(i)
            }
          palette[color] = points
        }
      }
      return {
        palette,
        retainedFills,
        corner: [...ctx.getImageData(0, 0, 1, 1).data]
      }
    }, retained)
}

test('appearance retains the real hero and catalog state across live changes', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page)
  const canvas = page.locator('canvas')
  await canvas.evaluate((node) => {
    node.dataset.retained = 'yes'
  })
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 35, box.y + 35)
  await page.mouse.down()
  await page.mouse.move(box.x + 65, box.y + 50, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('searchbox', { name: 'Search examples' }).fill('layout')
  const url = page.url()
  const count = await page.locator('#examples-result-count').textContent()
  const before = await paint(page)
  for (const points of Object.values(before.palette))
    expect(points.length).toBeGreaterThan(100)
  for (const mode of ['dark', 'light', 'dark']) {
    await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
    await expect(canvas).toHaveAttribute('data-retained', 'yes')
    expect(page.url()).toBe(url)
    expect(await page.locator('#examples-result-count').textContent()).toBe(
      count
    )
    const after = await paint(page, before.palette)
    expect(after.retainedFills).toBe(true)
    expect(after.corner).toEqual(
      mode === 'dark' ? [23, 29, 41, 255] : [244, 244, 241, 255]
    )
  }
  await page.getByRole('button', { name: 'Reset filters' }).click()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await page.reload()
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await page.getByLabel('Appearance', { exact: true }).selectOption('system')
  expect(
    await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)
  ).toBe('system')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
})

test('static early preference resolves before the app module', async ({
  page
}) => {
  await page.addInitScript(
    (storageKey) => localStorage.setItem(storageKey, 'dark'),
    key
  )
  await page.route('**/assets/index-*.js', (route) => route.abort())
  await page.goto('/gallery/')
  await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
    'dark'
  )
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  expect(
    await page.locator('body').evaluate((body) => getComputedStyle(body).color)
  ).toBe('rgb(241, 245, 251)')
})

for (const denied of [false, true]) {
  test(`storage fallback and in-memory choice (${denied ? 'denied' : 'malformed'})`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(
      ({ storageKey, deny }) => {
        if (deny) {
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('Denied', 'SecurityError')
            }
          })
        } else localStorage.setItem(storageKey, 'DARK')
      },
      { storageKey: key, deny: denied }
    )
    await open(page)
    await expect(page.getByLabel('Appearance', { exact: true })).toHaveValue(
      'system'
    )
    await page.getByLabel('Appearance', { exact: true }).selectOption('light')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'light'
    )
  })
}

test('native modes retain readable responsive navigation and keyboard focus', async ({
  page
}) => {
  await open(page)
  for (const width of [320, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    // Native entry at this width; resizing alone intentionally retains the camera.
    await open(page)
    for (const mode of ['light', 'dark']) {
      await page.getByLabel('Appearance', { exact: true }).selectOption(mode)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      await expect(
        page.getByRole('heading', {
          name: 'Map your system. Follow every dependency.'
        })
      ).toBeVisible()
      await expect(
        page.getByRole('link', {
          name: 'Open the dependency explorer',
          exact: true
        })
      ).toBeVisible()
      await expect(
        page
          .getByRole('navigation', { name: 'Primary' })
          .getByRole('link', { name: 'Playground' })
      ).toBeVisible()
      await page.getByLabel('Appearance', { exact: true }).focus()
      expect(
        await page
          .getByLabel('Appearance', { exact: true })
          .evaluate((node) => getComputedStyle(node).outlineStyle)
      ).toBe('solid')
      if (mode === 'dark') {
        const lightLabelPixels = await page
          .locator('canvas')
          .evaluate((node: HTMLCanvasElement) => {
            const data = node
              .getContext('2d')!
              .getImageData(0, 0, node.width, node.height).data
            let count = 0
            for (let i = 0; i < data.length; i += 4)
              if (data[i] === 241 && data[i + 1] === 245 && data[i + 2] === 251)
                count++
            return count
          })
        expect(lightLabelPixels).toBeGreaterThan(100)
      }
      if (evidence) {
        await page.screenshot({
          path: `${evidence}/gallery-${width}-${mode}.png`
        })
        await page
          .locator('.hero-visual')
          .screenshot({ path: `${evidence}/hero-${width}-${mode}.png` })
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
      }
    }
  }
})

test('the live hero remains selectable and appearance listeners clean up', async ({
  page
}) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    const counts = { added: 0, removed: 0 }
    Object.assign(window, { galleryMediaListeners: counts })
    window.matchMedia = (query) => {
      const media = original(query)
      const add = media.addEventListener.bind(media)
      const remove = media.removeEventListener.bind(media)
      media.addEventListener = (...args: Parameters<typeof add>) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          counts.added++
        add(...args)
      }
      media.removeEventListener = (...args: Parameters<typeof remove>) => {
        if (query === '(prefers-color-scheme: dark)' && args[0] === 'change')
          counts.removed++
        remove(...args)
      }
      return media
    }
  })
  await open(page)
  const canvas = page.locator('canvas')
  const point = await canvas.evaluate((node: HTMLCanvasElement) => {
    const data = node
      .getContext('2d')!
      .getImageData(0, 0, node.width, node.height).data
    for (let i = 0; i < data.length; i += 4) {
      const fill = (offset: number) =>
        data[offset] === 49 &&
        data[offset + 1] === 44 &&
        data[offset + 2] === 133
      // Solid node interior; purple edges share the semantic color but are thin.
      if (
        fill(i) &&
        [-4, 0, 4].every((dy) =>
          [-4, 0, 4].every((dx) => fill(i + (dy * node.width + dx) * 4))
        )
      ) {
        return {
          x: (((i / 4) % node.width) * node.clientWidth) / node.width,
          y: (Math.floor(i / 4 / node.width) * node.clientHeight) / node.height
        }
      }
    }
    throw new Error('Actual API/Payments node fill is absent')
  })
  const selectionPixels = () =>
    canvas.evaluate((node: HTMLCanvasElement) => {
      const data = node
        .getContext('2d')!
        .getImageData(0, 0, node.width, node.height).data
      let count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 217 && data[i + 1] === 119 && data[i + 2] === 6) count++
      return count
    })
  const unselected = await selectionPixels()
  await canvas.click({ position: point })
  await page.mouse.move(0, 0)
  await expect.poll(selectionPixels).toBeGreaterThan(unselected + 100)
  const selected = await selectionPixels()
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  // Outline antialiasing changes at its boundary against the new background.
  expect(await selectionPixels()).toBeGreaterThan(selected * 0.98)
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { galleryMediaListeners: unknown })
          .galleryMediaListeners
    )
  ).toEqual({ added: 1, removed: 0 })
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { galleryMediaListeners: unknown })
          .galleryMediaListeners
    )
  ).toEqual({ added: 1, removed: 1 })
})
