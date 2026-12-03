import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=inline-node-labels--edit-visible-node&viewMode=story'
  )
  await expect(page.getByTestId('gateway-label')).toHaveText('Gateway')
})

test('inline-node-labels reserves a trusted node double-click for editing and retains background zoom', async ({
  page
}) => {
  const graph = page.getByRole('region', { name: 'Editable label graph' })
  const canvas = graph.locator('canvas').first()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('The Canvas graph is not visible.')
  const position = { x: bounds.width / 2 - 75, y: bounds.height / 2 }
  const editor = page.getByRole('group', { name: 'Node label editor' })
  const draft = editor.getByRole('textbox')
  const zoom = page.getByTestId('graph-zoom')
  const store = page.getByTestId('store-version')
  const version = Number(await store.textContent())

  await graph.evaluate((surface) => {
    surface.addEventListener(
      'dblclick',
      (event) => {
        surface.dataset.lastDoubleClick = String(event.isTrusted)
      },
      { capture: true }
    )
  })
  await canvas.dblclick({ position })
  await expect(graph).toHaveAttribute('data-last-double-click', 'true')
  await expect(draft).toBeFocused()
  await expect(draft).toHaveAccessibleName('Label for Gateway')
  await expect(draft).toHaveJSProperty('selectionStart', 0)
  await expect(draft).toHaveJSProperty('selectionEnd', 7)
  const panel = await editor.boundingBox()
  if (!panel) throw new Error('The inline editor is not visible.')
  expect(panel.x + panel.width / 2 - bounds.x).toBeCloseTo(position.x, 0)
  expect(panel.y - bounds.y - position.y).toBeGreaterThan(0)
  await expect(zoom).toHaveText('1')

  await draft.fill('Dispatch gateway')
  await editor.getByRole('button', { name: 'Save label' }).click()
  await expect(editor).toHaveCount(0)
  await expect(graph).toBeFocused()
  await expect(page.getByTestId('gateway-label')).toHaveText('Dispatch gateway')
  await expect(store).toHaveText(String(version + 1))
  await expect(zoom).toHaveText('1')

  await canvas.dblclick({ position: { x: bounds.width / 2, y: 25 } })
  await expect(zoom).toHaveText('1.5')
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version + 1))
})

test('keyboard and mouse can discard or leave the editor without publishing a store change', async ({
  page
}) => {
  const graph = page.getByRole('region', { name: 'Editable label graph' })
  const open = page.getByRole('button', { name: 'Edit focused label' })
  const editor = page.getByRole('group', { name: 'Node label editor' })
  const draft = editor.getByRole('textbox')
  const save = editor.getByRole('button', { name: 'Save label' })
  const discard = editor.getByRole('button', { name: 'Discard' })
  const store = page.getByTestId('store-version')
  const version = Number(await store.textContent())
  const outside = page.getByRole('button', { name: 'Rename Gateway from host' })

  await graph.focus()
  await page.keyboard.press('F2')
  await expect(draft).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(editor).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('Label unchanged.')
  await expect(graph).toBeFocused()
  await expect(store).toHaveText(String(version))

  await page.keyboard.press('F2')
  await draft.fill('  Gateway  ')
  await page.keyboard.press('Enter')
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))

  await page.keyboard.press('F2')
  await draft.fill('Abandoned draft')
  await page.keyboard.press('Tab')
  await expect(save).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(discard).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(outside).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))

  await open.click()
  await draft.fill('Abandoned draft')
  await page.keyboard.press('Shift+Tab')
  await expect(graph).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))

  await open.click()
  await draft.fill('Abandoned draft')
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))

  await open.click()
  await draft.fill('Abandoned draft')
  await discard.click()
  await expect(open).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))

  await open.click()
  await draft.fill('Abandoned draft')
  const appearance = page.getByLabel('Appearance')
  await appearance.click()
  await expect(appearance).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(store).toHaveText(String(version))
  await expect(page.getByTestId('gateway-label')).toHaveText('Gateway')
})

test('clicking noninteractive editor padding preserves the draft and the current focus', async ({
  page
}) => {
  const open = page.getByRole('button', { name: 'Edit focused label' })
  const editor = page.getByRole('group', { name: 'Node label editor' })
  const draft = editor.getByRole('textbox')
  const save = editor.getByRole('button', { name: 'Save label' })
  const store = page.getByTestId('store-version')
  const version = Number(await store.textContent())

  await open.click()
  await draft.fill('Local dispatch')
  await editor.evaluate((panel) => {
    panel.addEventListener('mousedown', (event) => {
      panel.setAttribute(
        'data-padding-press',
        String(event.isTrusted && event.target === panel)
      )
    })
  })
  const padding = { x: 4, y: 4 }
  await editor.click({ position: padding })
  await expect(editor).toHaveAttribute('data-padding-press', 'true')
  await expect(draft).toBeFocused()
  await expect(draft).toHaveValue('Local dispatch')
  await expect(store).toHaveText(String(version))

  await page.keyboard.press('Tab')
  await expect(save).toBeFocused()
  await editor.click({ position: padding })
  await expect(save).toBeFocused()
  await expect(draft).toHaveValue('Local dispatch')
  await page.keyboard.press('Enter')
  await expect(open).toBeFocused()
  await expect(editor).toHaveCount(0)
  await expect(page.getByTestId('gateway-label')).toHaveText('Local dispatch')
  await expect(store).toHaveText(String(version + 1))
})

test('arrow keys reach another visible node and F2 falls back after removal', async ({
  page
}) => {
  const graph = page.getByRole('region', { name: 'Editable label graph' })
  const open = page.getByRole('button', { name: 'Edit focused label' })
  const draft = page
    .getByRole('group', { name: 'Node label editor' })
    .getByRole('textbox')
  const remove = page.getByRole('button', { name: 'Remove Gateway from host' })
  const store = page.getByTestId('store-version')
  const version = Number(await store.textContent())
  const status = page.getByRole('status')

  await open.focus()
  await page.keyboard.press('Tab')
  await expect(graph).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(status).toContainText('Focused Archive.')
  await page.keyboard.press('F2')
  await expect(draft).toHaveAccessibleName('Label for Archive')
  await expect(draft).toBeFocused()
  await expect(graph).toHaveAccessibleDescription(/Left or Right Arrow/)
  await page.keyboard.press('Escape')
  await expect(graph).toBeFocused()

  await page.keyboard.press('ArrowLeft')
  await expect(status).toContainText('Focused Gateway.')
  await page.keyboard.press('F2')
  await expect(draft).toHaveAccessibleName('Label for Gateway')
  await page.keyboard.press('Escape')
  await expect(graph).toBeFocused()
  await expect(store).toHaveText(String(version))

  for (let index = 0; index < 3; index++) await page.keyboard.press('Tab')
  await expect(remove).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('gateway-label')).toHaveText('Removed')
  for (let index = 0; index < 3; index++) await page.keyboard.press('Shift+Tab')
  await expect(graph).toBeFocused()
  await page.keyboard.press('F2')
  await expect(draft).toHaveAccessibleName('Label for Archive')
  await expect(draft).toBeFocused()
  await expect(store).toHaveText(String(version + 1))
  await page.keyboard.press('Escape')
  await expect(graph).toBeFocused()
})

test('a host edit, a view filter and node removal keep drafts out of the store', async ({
  page
}) => {
  const open = page.getByRole('button', { name: 'Edit focused label' })
  const draft = page.getByRole('textbox', { name: /^Label for / })
  const status = page.getByRole('status')
  const store = page.getByTestId('store-version')
  const gateway = page.getByTestId('gateway-label')
  const version = Number(await store.textContent())

  await open.click()
  await draft.fill('Stale draft')
  await page.getByRole('button', { name: 'Rename Gateway from host' }).click()
  await expect(draft).toBeFocused()
  await expect(gateway).toHaveText('Operations gateway')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('Conflict.')
  await expect(open).toBeFocused()
  await expect(store).toHaveText(String(version + 1))
  await expect(gateway).toHaveText('Operations gateway')

  await open.click()
  await expect(draft).toHaveValue('Operations gateway')
  await draft.fill('Filtered draft')
  await page.getByRole('button', { name: 'Hide Gateway with a filter' }).click()
  await expect(status).toHaveText(
    'Node no longer visible or focused. Draft discarded.'
  )
  await expect(draft).toHaveCount(0)
  await expect(open).toBeFocused()
  await open.click()
  await expect(draft).toHaveCount(0)
  await expect(store).toHaveText(String(version + 1))
  await expect(gateway).toHaveText('Operations gateway')

  await page.getByRole('button', { name: 'Show Gateway' }).click()
  await open.click()
  await draft.fill('Removed draft')
  await page.getByRole('button', { name: 'Remove Gateway from host' }).click()
  await expect(status).toHaveText('Node removed. Draft discarded.')
  await expect(open).toBeFocused()
  await expect(draft).toHaveCount(0)
  await expect(gateway).toHaveText('Removed')
  await expect(store).toHaveText(String(version + 2))
  await open.click()
  await expect(draft).toHaveCount(0)
  await expect(store).toHaveText(String(version + 2))
})

test('Chromium IME owns Enter and Escape until native composition ends', async ({
  page,
  browserName
}) => {
  test.skip(
    browserName !== 'chromium',
    'Uses Chromium native IME input via CDP.'
  )
  const open = page.getByRole('button', { name: 'Edit focused label' })
  const draft = page.getByRole('textbox', { name: 'Label for Gateway' })
  const store = page.getByTestId('store-version')
  const version = Number(await store.textContent())
  await open.click()
  await draft.evaluate((element) => {
    element.addEventListener('compositionstart', (event) => {
      element.setAttribute('data-composition-started', String(event.isTrusted))
    })
    element.addEventListener('compositionend', () => {
      element.setAttribute('data-composition-ended', '')
    })
    element.addEventListener('keydown', (event) => {
      element.setAttribute('data-key', `${event.key}:${event.isTrusted}`)
    })
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', {
    text: 'か',
    selectionStart: 1,
    selectionEnd: 1
  })
  await expect(draft).toHaveAttribute('data-composition-started', 'true')
  await page.keyboard.press('Enter')
  await expect(draft).toHaveAttribute('data-key', 'Enter:true')
  await expect(draft).toBeFocused()
  await expect(store).toHaveText(String(version))
  await cdp.send('Input.imeSetComposition', {
    text: 'かな',
    selectionStart: 2,
    selectionEnd: 2
  })
  await page.keyboard.press('Escape')
  await expect(draft).toHaveAttribute('data-key', 'Escape:true')
  await expect(draft).toBeFocused()
  await expect(store).toHaveText(String(version))
  await cdp.send('Input.insertText', { text: 'かな' })
  await expect(draft).toHaveAttribute('data-composition-ended', '')
  await expect(draft).toHaveValue('かな')

  await page.keyboard.press('Enter')
  await expect(draft).toHaveCount(0)
  await expect(open).toBeFocused()
  await expect(page.getByTestId('gateway-label')).toHaveText('かな')
  await expect(store).toHaveText(String(version + 1))
  await cdp.detach()
})
