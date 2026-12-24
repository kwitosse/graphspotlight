import { expect, test } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

for (const flavor of ['vanilla', 'react']) {
  for (const width of [1440, 390, 320]) {
    test(`${flavor} first-graph preview exposes its controls and full Canvas at ${String(width)}px`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
      await page.goto(`/docs/getting-started/${flavor}-payments.html`)
      const preview = page.locator('.tutorial-preview iframe')
      await expect(preview).toHaveCount(1)
      const canvas = preview.contentFrame().locator('canvas')
      await expect(canvas).toHaveCount(1)
      await expect(canvas).toBeVisible()
      const geometry = await canvas.evaluate((element) => {
        const bounds = element.getBoundingClientRect()
        return {
          canvas: {
            top: bounds.top,
            bottom: bounds.bottom,
            height: bounds.height
          },
          viewport: { width: window.innerWidth, height: window.innerHeight },
          scrollY: window.scrollY,
          scrollWidth: document.documentElement.scrollWidth,
          controls: [...document.querySelectorAll('textarea, select, button')]
            .filter((control) => control.getClientRects().length > 0)
            .map((control) => {
              const rect = control.getBoundingClientRect()
              return {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right
              }
            })
        }
      })
      expect(geometry.scrollY).toBe(0)
      expect(geometry.canvas.height).toBeGreaterThan(0)
      expect(geometry.canvas.top).toBeGreaterThanOrEqual(0)
      expect(geometry.canvas.bottom).toBeLessThanOrEqual(
        geometry.viewport.height
      )
      expect(geometry.controls.length).toBeGreaterThan(0)
      for (const control of geometry.controls) {
        expect(control.top).toBeGreaterThanOrEqual(0)
        expect(control.bottom).toBeLessThanOrEqual(geometry.viewport.height)
        expect(control.left).toBeGreaterThanOrEqual(0)
        expect(control.right).toBeLessThanOrEqual(geometry.viewport.width)
      }
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewport.width)
    })

    test(`${flavor} first-graph exercise adds Payments in the live preview at ${width}px`, async ({
      browser,
      browserName,
      baseURL
    }, testInfo) => {
      const touch = width < 500
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: touch ? 844 : 1000 },
        hasTouch: touch,
        // Firefox does not emulate mobile viewports.
        isMobile: touch && browserName !== 'firefox',
        permissions: clipboardPermissions(browserName)
      })
      await recordClipboardWrites(context)
      try {
        const page = await context.newPage()
        await page.goto(`/docs/getting-started/${flavor}-payments.html`)
        const preview = page.locator('.tutorial-preview iframe')
        const task = page
          .locator('.vp-doc p')
          .filter({ hasText: 'Add Payments to the JSON' })
        await expect(task).toContainText('Orders → Payments')
        const taskBox = (await task.boundingBox())!
        expect(taskBox.y + taskBox.height).toBeLessThan(
          (await preview.boundingBox())!.y
        )

        const frame = preview.contentFrame()
        const canvas = frame.locator('canvas')
        const status = frame.locator('#status')
        await expect(status).toContainText('Loaded 3 services')
        const graphPixels = () =>
          canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
        const original = await graphPixels()

        const hint = page.locator('details').filter({ hasText: 'Get a hint' })
        const solution = page
          .locator('details')
          .filter({ hasText: 'See the complete JSON solution' })
        await expect(hint).not.toHaveAttribute('open')
        await expect(solution).not.toHaveAttribute('open')
        await hint.locator('summary').press('Enter')
        await expect(hint).toHaveAttribute('open', '')
        await expect(hint).toContainText('Keep the existing records.')
        await expect(solution).not.toHaveAttribute('open')
        const summary = solution.locator('summary')
        if (touch) await summary.tap()
        else await summary.click()
        await expect(solution).toHaveAttribute('open', '')
        const code = await solution.locator('code').innerText()
        expect(JSON.parse(code).dependencies).toContainEqual({
          from: 'orders',
          to: 'payments'
        })
        const copy = solution.locator('button.copy')
        if (touch) await copy.tap()
        else await copy.click()
        await expect.poll(() => readClipboard(page, browserName)).toBe(code)

        // Put the caret in the preview like a reader would. Firefox does not
        // move focus into an iframe on a scripted focus() while the parent
        // page holds focus, so a bare fill() would type nowhere.
        const records = frame.getByLabel('Your service records (JSON)')
        if (touch) await records.tap()
        else await records.click()
        await records.fill(code)
        const load = frame.getByRole('button', { name: 'Load records' })
        if (touch) await load.tap()
        else await load.click()
        await expect(status).toContainText('Loaded 4 services')
        await expect.poll(graphPixels).not.toBe(original)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth)
        ).toBeLessThanOrEqual(width)
        await canvas.screenshot({ path: testInfo.outputPath('payments.png') })
      } finally {
        await context.close()
      }
    })
  }
}

for (const [framework, width] of [
  ['vanilla', 1440],
  ['react', 390]
] as const) {
  test(`${framework} quick start exposes keyboard details and adds Payments at ${width}px`, async ({
    page,
    request
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`/docs/getting-started/${framework}.html`)
    const preview = page.locator('.tutorial-preview')
    await preview.locator('iframe').scrollIntoViewIfNeeded()
    const frame = preview.frameLocator('iframe')
    const canvas = frame.locator('canvas')
    await expect(canvas).toBeVisible()
    await expect(frame.locator('nav')).toHaveCount(0)
    const inspect = frame.getByRole('button', {
      name: 'Inspect Gateway → Orders'
    })
    await inspect.focus()
    await page.keyboard.press('Enter')
    await expect(frame.locator('#clicked')).toHaveText('Gateway → Orders')
    const pixels = () =>
      canvas.evaluate((surface: HTMLCanvasElement) => surface.toDataURL())
    const before = await pixels()
    const addPayments = frame.getByRole('button', { name: 'Add Payments' })
    await page.keyboard.press('Tab')
    await expect(addPayments).toBeFocused()
    await page.keyboard.press('Enter')
    const update = frame.locator('#updated')
    await expect(update).toHaveText('Payments added.')
    await expect(inspect).toBeFocused()
    await expect(addPayments).toBeDisabled()
    await expect(addPayments).toHaveAccessibleDescription('Payments added.')
    if (framework === 'vanilla') {
      await expect(frame.getByRole('img')).toHaveAccessibleName(
        'Gateway connects to Orders, which connects to Database and Payments'
      )
    }
    await expect(frame.locator('#clicked')).toHaveText('Gateway → Orders')
    await expect.poll(pixels).not.toBe(before)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    expect(
      (await request.get(`/${framework}/quick-start/source.tar`)).ok()
    ).toBe(true)
    await preview.screenshot({ path: testInfo.outputPath('quick-start.png') })

    await page.goto(`/${framework}/quick-start/index.html`)
    const directAddPayments = page.getByRole('button', { name: 'Add Payments' })
    await expect(directAddPayments).toBeVisible()
    // WebKit reports `body` as inactive in an unfocused window; compare the
    // active element directly so every browser checks the same thing.
    expect(
      await page.evaluate(() => document.activeElement === document.body)
    ).toBe(true)
    await directAddPayments.evaluate((button: HTMLButtonElement) =>
      button.click()
    )
    await expect(page.locator('#updated')).toHaveText('Payments added.')
    // WebKit reports `body` as inactive in an unfocused window; compare the
    // active element directly so every browser checks the same thing.
    expect(
      await page.evaluate(() => document.activeElement === document.body)
    ).toBe(true)
  })
}

test('Vanilla starter reports a zero-height graph before mounting', async ({
  page
}) => {
  await page.route('**/first-graph-assets/*.css', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()) + '\n.graph { height: 0 }'
    })
  })
  await page.goto('/vanilla/quick-start/index.html')
  await expect(page.locator('#clicked')).toContainText(
    'Give the graph container a width and height.'
  )
  await expect(page.locator('canvas')).toHaveCount(0)
})

for (const framework of ['vanilla', 'react']) {
  for (const { width, touch } of [
    { width: 320, touch: false },
    { width: 320, touch: true },
    { width: 390, touch: false },
    { width: 390, touch: true },
    { width: 1440, touch: false }
  ]) {
    test(`${framework} quick start inspects every dependency by ${touch ? 'touch' : 'keyboard'} at ${width}px`, async ({
      browser,
      browserName,
      baseURL
    }) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: 900 },
        colorScheme: 'light',
        hasTouch: touch,
        isMobile: touch && browserName !== 'firefox'
      })
      try {
        const page = await context.newPage()
        await page.goto(`/docs/getting-started/${framework}.html`)
        await page.locator('.tutorial-preview iframe').scrollIntoViewIfNeeded()
        const preview = page.frameLocator('.tutorial-preview iframe')
        // The React component contains a readable item list.
        const surfaceRole = framework === 'react' ? 'group' : 'img'
        const controls = preview.locator('.controls')
        const canvas = preview.locator('canvas')
        const gateway = controls.getByRole('button', {
          name: 'Inspect Gateway → Orders'
        })
        const add = controls.getByRole('button', { name: 'Add Payments' })
        const database = controls.getByRole('button', {
          name: 'Inspect Orders → Database'
        })
        const payments = controls.getByRole('button', {
          name: 'Inspect Orders → Payments'
        })
        const picked = controls.locator('#clicked')
        const pixels = () =>
          canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
        const background = () =>
          canvas.evaluate((element: HTMLCanvasElement) =>
            Array.from(element.getContext('2d')!.getImageData(2, 2, 1, 1).data)
          )

        await expect(picked).toHaveText('Select a dependency.')
        await expect(gateway).toHaveAttribute('aria-pressed', 'false')
        await expect(payments).toHaveCount(0)
        await expect(
          preview.getByRole(surfaceRole, {
            name: 'Gateway connects to Orders, which connects to Database',
            exact: true
          })
        ).toBeVisible()
        // WebKit draws no frames for an iframe that is off screen.
        await canvas.scrollIntoViewIfNeeded()
        await expect.poll(background).toEqual([248, 250, 255, 255])

        if (!touch) await gateway.focus()
        async function inspect(
          button: typeof gateway,
          label: string,
          key = 'Enter'
        ) {
          const before = await pixels()
          if (touch) await button.tap()
          else {
            await expect(button).toBeFocused()
            await page.keyboard.press(key)
            await expect(button).toBeFocused()
          }
          await expect(picked).toHaveText(label)
          await expect(button).toHaveAttribute('aria-pressed', 'true')
          await expect(
            controls.getByRole('button', { pressed: true })
          ).toHaveCount(1)
          await expect.poll(pixels).not.toBe(before)
        }

        await inspect(gateway, 'Gateway → Orders', 'Space')
        if (!touch) {
          await page.keyboard.press('Tab')
          await expect(add).toBeFocused()
          await page.keyboard.press('Tab')
        }
        await inspect(database, 'Orders → Database')
        await expect(gateway).toHaveAttribute('aria-pressed', 'false')

        if (touch) await add.tap()
        else {
          await page.keyboard.press('Shift+Tab')
          await expect(add).toBeFocused()
          await page.keyboard.press('Enter')
          await expect(gateway).toBeFocused()
        }
        await expect(add).toBeDisabled()
        await expect(controls.locator('#updated')).toHaveText('Payments added.')
        await expect(database).toHaveAttribute('aria-pressed', 'true')
        await expect(picked).toHaveText('Orders → Database')
        await expect(
          preview.getByRole(surfaceRole, {
            name: 'Gateway connects to Orders, which connects to Database and Payments',
            exact: true
          })
        ).toBeVisible()
        if (!touch) {
          await page.keyboard.press('Tab')
          await expect(database).toBeFocused()
          await page.keyboard.press('Tab')
        }
        await inspect(payments, 'Orders → Payments')

        expect(
          await controls.evaluate((element) => {
            const canvasBounds = document
              .querySelector('canvas')!
              .getBoundingClientRect()
            const buttons = [...element.querySelectorAll('button')]
            return (
              window.scrollY === 0 &&
              document.documentElement.scrollWidth <= window.innerWidth &&
              buttons.every((button) => {
                const rect = button.getBoundingClientRect()
                return (
                  rect.top >= canvasBounds.bottom &&
                  rect.left >= 0 &&
                  rect.right <= window.innerWidth &&
                  rect.bottom <= window.innerHeight &&
                  rect.height >= 44 &&
                  document.elementFromPoint(
                    rect.x + rect.width / 2,
                    rect.y + rect.height / 2
                  ) === button
                )
              })
            )
          })
        ).toBe(true)

        if (width === 1440) {
          await page.emulateMedia({ colorScheme: 'dark' })
          await expect.poll(background).toEqual([23, 29, 41, 255])
          await expect(payments).toBeFocused()
          await expect(payments).toHaveAttribute('aria-pressed', 'true')
          await expect(picked).toHaveText('Orders → Payments')
        }
      } finally {
        await context.close()
      }
    })
  }
}
