import { expect, test, type Page } from '@playwright/test'

async function waitForCanvasPaint(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
}

for (const example of [
  { path: '/vanilla/interaction/', host: '#graph' },
  { path: '/react/callbacks/', host: '[aria-label="Keyboard callback graph"]' }
]) {
  test(`${example.path} keyboard focus, edges, selection and form ownership`, async ({
    page
  }) => {
    await page.goto(example.path)
    const host = page.locator(example.host)
    await expect(page.locator('[data-focus-status]')).toHaveText(
      'No focused item'
    )
    const canvas = host.locator('canvas')
    await waitForCanvasPaint(page)
    const withoutFocus = await canvas.evaluate((element) => element.toDataURL())
    await host.focus()
    await page.keyboard.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', 'node:plan')
    await expect(host).toHaveAttribute('data-keyboard-selection', '')
    await waitForCanvasPaint(page)
    const withFocus = await canvas.evaluate((element) => element.toDataURL())
    expect(withFocus).not.toBe(withoutFocus)
    await page.keyboard.press('Shift+Escape')
    await expect(host).toHaveAttribute('data-focus', '')
    await waitForCanvasPaint(page)
    await expect
      .poll(() => canvas.evaluate((element) => element.toDataURL()))
      .toBe(withoutFocus)
    await page.keyboard.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', 'node:plan')
    await host.evaluate((element) => {
      const editor = document.createElement('div')
      editor.contentEditable = 'true'
      editor.setAttribute('aria-label', 'Embedded editor')
      element.append(editor)
    })
    const editor = page.getByLabel('Embedded editor')
    await editor.fill('draft')
    await editor.press('Space')
    await editor.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', 'node:plan')
    await expect(host).toHaveAttribute('data-keyboard-selection', '')
    await editor.evaluate((element) => element.remove())
    await host.focus()
    await page.keyboard.press('Space')
    await expect(host).toHaveAttribute('data-keyboard-selection', 'plan')
    await page.keyboard.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', 'node:build')
    await expect(host).toHaveAttribute('data-keyboard-selection', 'plan')
    await waitForCanvasPaint(page)
    const beforeFit = await canvas.evaluate((element) => element.toDataURL())
    await page.keyboard.press('Enter')
    await expect
      .poll(() => canvas.evaluate((element) => element.toDataURL()))
      .not.toBe(beforeFit)
    await page.keyboard.press('Shift+Escape')
    await expect(host).toHaveAttribute('data-focus', '')
    await expect(host).toHaveAttribute('data-keyboard-selection', 'plan')
    await page.getByLabel('Keyboard item kind').selectOption('edge')
    await host.focus()
    await page.keyboard.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', 'edge:plan-build')
    await page.keyboard.press('Space')
    await expect(host).toHaveAttribute(
      'data-keyboard-selection',
      'plan,plan-build'
    )
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(host).toHaveAttribute('data-keyboard-selection', '')
    await expect(host).toHaveAttribute('data-focus', 'edge:plan-build')
    const filter = page.getByLabel('Keyboard ID filter')
    await filter.fill('verify')
    await expect(host).toHaveAttribute('data-focus', '')
    await filter.press('f')
    await expect(filter).toHaveValue('verifyf')
    await filter.fill('')
    await page.getByLabel('Keyboard shortcuts').uncheck()
    await host.focus()
    await page.keyboard.press('ArrowRight')
    await expect(host).toHaveAttribute('data-focus', '')
    await page.getByLabel('Keyboard shortcuts').check()
    await host.focus()
    await page.keyboard.press('Tab')
    await expect(host).not.toBeFocused()
  })
}
