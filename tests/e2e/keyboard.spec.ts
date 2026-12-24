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
    // The first picture of the fade still equals the one without focus.
    await expect
      .poll(() => canvas.evaluate((element) => element.toDataURL()))
      .not.toBe(withoutFocus)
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

test('the Vanilla context menu follows keyboard focus and returns to the graph', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/interaction/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')

  await graph.focus()
  await page.keyboard.press('ArrowRight')
  await expect(graph).toHaveAttribute('data-focus', 'node:plan')
  await page.keyboard.press('Space')
  await page.keyboard.press('Shift+F10')

  const nodeMenu = page.getByRole('menu', { name: 'Menu for node plan' })
  const nodeFocus = nodeMenu.getByRole('menuitem', { name: 'Focus' })
  const nodeInspect = nodeMenu.getByRole('menuitem', { name: 'Inspect' })
  await expect(nodeFocus).toBeFocused()
  await expect(nodeFocus).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('ArrowDown')
  await expect(nodeInspect).toBeFocused()
  await page.keyboard.press('Home')
  await expect(nodeFocus).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(nodeInspect).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(nodeMenu).toBeHidden()
  await expect(graph).toBeFocused()
  await expect(graph).toHaveAttribute('data-keyboard-selection', 'plan')

  await page.getByLabel('Keyboard item kind').selectOption('edge')
  await graph.focus()
  await page.keyboard.press('ArrowRight')
  await expect(graph).toHaveAttribute('data-focus', 'edge:plan-build')
  await page.keyboard.press('ContextMenu')
  const edgeMenu = page.getByRole('menu', { name: 'Menu for edge plan-build' })
  await expect(edgeMenu.getByRole('menuitem', { name: 'Focus' })).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toHaveText('Inspect edge plan-build')
  await expect(edgeMenu).toBeHidden()
  await expect(graph).toBeFocused()

  await page.keyboard.press('Shift+F10')
  await expect(edgeMenu).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(edgeMenu).toBeHidden()
  await expect(
    page.getByRole('button', { name: 'Select Plan + Build for group drag' })
  ).toBeFocused()

  await page.getByLabel('Keyboard shortcuts').uncheck()
  await graph.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menu')).toBeHidden()

  await page.getByLabel('Keyboard shortcuts').check()
  await graph.evaluate((element) => {
    const editor = document.createElement('input')
    editor.setAttribute('aria-label', 'Embedded input')
    // Overlay it like a real in-graph editor. An in-flow child makes a
    // min-height graph container grow without limit (#367).
    editor.style.position = 'absolute'
    editor.style.top = '8px'
    editor.style.left = '8px'
    element.append(editor)
  })
  const editor = page.getByLabel('Embedded input')
  await editor.focus()
  await page.keyboard.press('Shift+F10')
  await expect(editor).toBeFocused()
  await expect(page.getByRole('menu')).toBeHidden()
  expect(errors).toEqual([])
})

test('React node, edge and background clicks focus the graph and enable shortcuts', async ({
  page
}) => {
  await page.goto('/react/callbacks/')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  const outside = page.getByRole('button', { name: 'Replace graph data' })
  await expect(host).toHaveAttribute('data-positions', /.+/)
  const nodes = JSON.parse((await host.getAttribute('data-positions'))!) as {
    id: string
    screen: { x: number; y: number }
  }[]
  const plan = nodes.find(({ id }) => id === 'plan')!.screen
  const build = nodes.find(({ id }) => id === 'build')!.screen
  for (const point of [
    plan,
    { x: (plan.x + build.x) / 2, y: (plan.y + build.y) / 2 },
    { x: 8, y: 8 }
  ]) {
    await outside.evaluate((button) => button.focus({ preventScroll: true }))
    const box = (await surface.boundingBox())!
    await page.mouse.click(box.x + point.x, box.y + point.y)
    await expect(surface).toBeFocused()
  }
  await page.keyboard.press('ArrowRight')
  await expect(host).toHaveAttribute('data-focus', 'node:plan')
  await page.keyboard.press('Space')
  await expect(host).toHaveAttribute('data-keyboard-selection', 'plan')
  await page.keyboard.press('Escape')
  await expect(host).toHaveAttribute('data-keyboard-selection', '')
  await surface.evaluate((element) => {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Graph overlay input')
    input.style.position = 'absolute'
    input.style.top = '12px'
    input.style.left = '12px'
    element.append(input)
  })
  const input = page.getByRole('textbox', { name: 'Graph overlay input' })
  await input.click()
  await expect(input).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(host).toHaveAttribute('data-focus', 'node:plan')
})
