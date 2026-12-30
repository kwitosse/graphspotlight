import { expect, test, type Locator, type Page } from '@playwright/test'

import { pictureSettled } from './support/paint.js'

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} groups, controls, minimap and tree`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    // The name of a closed group ends with its number of hidden nodes.
    const grouped = page.getByLabel('Grouped services', { exact: true })
    const button = (name: string, area: Page | Locator = page) =>
      area.getByRole('button', { name: new RegExp(`^${name}( \\+\\d+)?$`) })
    const closedGroups = page.getByLabel('Closed groups')
    const closedTeams = page.getByLabel('Closed teams')

    const databases = button('Databases', grouped)
    await expect(databases).toHaveText('+2')
    await expect(databases).toHaveAccessibleName('Databases +2')
    await databases.click()
    await expect(closedGroups).toHaveText('None')
    await expect(databases).toHaveAttribute('aria-expanded', 'true')
    await button('Shop', grouped).click()
    await expect(closedGroups).toHaveText('shop')
    await expect(button('Shop', grouped)).toHaveText('+4')
    await expect(button('Shop', grouped)).toBeFocused()
    await button('Open all groups').click()
    await expect(databases).toBeVisible()

    const inside = page.getByRole('group', { name: 'Graph controls' })
    const zoomIn = inside.getByRole('button', { name: 'Zoom in' })
    // The limit of the camera switches the button off.
    await expect(async () => {
      await zoomIn.click({ timeout: 500 }).catch(() => {})
      await expect(zoomIn).toBeDisabled({ timeout: 100 })
    }).toPass()
    await inside.getByRole('button', { name: 'Show whole graph' }).click()
    await expect(zoomIn).toBeEnabled()
    await expect(
      page.getByRole('group', { name: 'Service overview', exact: true })
    ).toHaveCount(1)
    // The grid lies behind the graph.
    await expect(
      grouped
        .locator('canvas[aria-hidden]:not([data-graphora-renderer])')
        .first()
    ).toBeVisible()
    await button('Go to Web').click()

    // Two clicks move a node, for people who cannot drag.
    const services = page.getByLabel('Grouped services', { exact: true })
    const move = inside.getByRole('button', { name: 'Move selection' })
    await expect(move).toBeDisabled()
    await services.getByRole('listbox').focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    const name = await services
      .getByRole('option', { selected: true })
      .textContent()
    await move.click()
    await expect(move).toHaveAttribute('aria-pressed', 'true')
    const picture = services.locator('[data-graphora-renderer]')
    const { width, height } = (await picture.boundingBox())!
    await picture.click({ position: { x: width / 2, y: height - 30 } })
    await expect(move).toHaveAttribute('aria-pressed', 'false')
    await expect(services.getByRole('option', { selected: true })).toHaveText(
      name!
    )
    // The button works on the same node again, now with the keyboard.
    await move.press('Enter')
    await move.press('ArrowUp')
    await expect(inside.getByRole('status')).toHaveText(/^Moved \d+ up$/)
    await page.keyboard.press('Escape')
    await expect(move).toHaveAttribute('aria-pressed', 'false')

    const outside = page.getByRole('group', { name: 'Zoom the org chart' })
    await expect(outside.getByRole('button')).toHaveCount(3)
    const ben = button('Ben', page.getByLabel('Org chart', { exact: true }))
    await ben.scrollIntoViewIfNeeded()
    // Wait until the first arrangement has settled.
    let before = await ben.boundingBox()
    await expect(async () => {
      const now = await ben.boundingBox()
      const same = now?.x === before?.x && now?.y === before?.y
      before = now
      expect(same).toBe(true)
    }).toPass()
    await ben.click()
    await expect(ben).toHaveText('+5')
    await expect(closedTeams).toHaveText('Emil, Ben')
    await expect(ben).toBeFocused()
    // The other branch closes the gap, and the pressed node stays in place.
    const after = (await ben.boundingBox())!
    expect(
      Math.abs(after.x + after.width / 2 - before!.x - before!.width / 2)
    ).toBeLessThan(2)
    expect(Math.abs(after.y - before!.y)).toBeLessThan(2)
    await page.keyboard.press('Enter')
    await expect(closedTeams).toHaveText('Emil')

    // Two teams, one of them closed, and nothing to press.
    const fixed = page.getByLabel('Fixed org chart', { exact: true })
    await expect(fixed.locator('canvas').first()).toBeVisible()
    await expect(fixed.locator('[aria-expanded]')).toHaveCount(0)
    await expect(
      page.getByRole('group', { name: 'Fixed chart overview', exact: true })
    ).toBeVisible()

    const timeline = page.getByRole('group', { name: 'Timeline' })
    const time = timeline.getByRole('slider', { name: 'Time' })
    await expect(time).toHaveAttribute('aria-valuetext', '2024')
    await time.press('ArrowLeft')
    await expect(time).toHaveAttribute('aria-valuetext', '2023')
    await expect(page.getByLabel('Shown year')).toHaveText('2023')
    if (framework !== 'angular') {
      await page.getByRole('button', { name: 'One year back' }).click()
      await expect(time).toHaveAttribute('aria-valuetext', '2022')
      const toggle = page.getByRole('button', { name: /^Play (or|the)/ })
      await toggle.click()
      await expect(timeline.getByRole('button')).toHaveAccessibleName(/pause/i)
    }

    const period = page.getByRole('group', { name: 'Period' })
    const shown = page.getByLabel('Shown period')
    await expect(shown).toHaveText('2020 to 2022')
    await page.getByRole('button', { name: 'One year later' }).click()
    await expect(shown).toHaveText('2021 to 2023')
    await period.getByRole('slider', { name: 'From' }).press('ArrowRight')
    await expect(shown).toHaveText('2022 to 2023')
    await period.getByRole('slider', { name: 'To' }).press('End')
    await expect(shown).toHaveText('2022 to 2024')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} search, filter, details and menu`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    // Svelte shows a second set next to another graph.
    const search = page.getByRole('combobox', { name: 'Search' }).first()
    await page.getByRole('button', { name: 'Find a service' }).click()
    await expect(search).toBeFocused()
    await search.pressSequentially('pay')
    await search.press('Enter')
    const details = page.getByRole('region', { name: 'Payments', exact: true })
    await expect(details).toContainText('Ask the Finance team')
    await expect(details).toContainText('Connected to (2)')

    // The found node is in the middle once the camera has arrived.
    const graph = search.locator(
      'xpath=ancestor::*[canvas or .//canvas][1]//canvas'
    )
    const entry = page.getByRole('menuitem', { name: 'Open runbook' })
    await expect(async () => {
      await graph.first().click({ button: 'right' })
      await expect(entry).toBeFocused({ timeout: 200 })
      // A camera that still moves closes the menu again with its next picture.
      await page.waitForTimeout(300)
      await expect(entry).toBeFocused({ timeout: 200 })
    }).toPass()
    await entry.press('Enter')
    await expect(page.getByLabel('Chosen entry')).toHaveText(
      'Runbook of Payments'
    )

    await page.getByRole('button', { name: 'Only finance' }).click()
    await expect(details).toContainText('Connected to (1)')
    await page.getByRole('button', { name: 'Filter, 1 off' }).click()
    await page.getByRole('checkbox', { name: 'Shop 2' }).check()
    await expect(details).toContainText('Connected to (2)')
    await page.keyboard.press('Escape')

    await details.getByRole('button', { name: 'Close' }).click()
    await expect(details).toBeHidden()

    // A hidden node stays in the search, with a note.
    const ledger = page.getByRole('search').getByRole('option')
    const focus = page.getByRole('button', {
      name: 'Only what leads to payments'
    })
    await focus.click()
    // An open list keeps its marks, so type again if the graph was not ready.
    await expect(async () => {
      await search.fill('ledger')
      await expect(ledger).toHaveText('Ledgerhidden', { timeout: 200 })
    }).toPass()
    await focus.click()
    await expect(async () => {
      await search.fill('ledg')
      await expect(ledger).toHaveText('Ledger', { timeout: 200 })
    }).toPass()
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} range, hidden nodes and colors by data`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Machines', { exact: true })
    const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
    const items = list.getByRole('option')
    const change = page.getByLabel('Last change')
    await expect(items).toHaveCount(7)

    // The saw loses both of its edges, and the drill keeps one.
    await page.getByRole('button', { name: 'Busy machines only' }).click()
    await expect(change).toHaveText('Load from 50')
    await expect(items).toHaveCount(3)
    await page.getByRole('button', { name: 'Busy machines only' }).click()
    await expect(change).toHaveText('Every load')

    await page.getByRole('button', { name: 'Color by hall or load' }).click()
    await expect(change).toHaveText('Color: Hall')
    await expect(
      graph.getByRole('button', { name: 'A', exact: true })
    ).toBeVisible()

    await list.focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+F10')
    await page.getByRole('menuitem', { name: 'Show only this' }).press('Enter')
    await expect(change).toHaveText('Hidden: saw, drill, oven')
    await expect(items).toHaveCount(1)
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect(items).toHaveCount(7)
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} menu with a submenu, shortcut and own content`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const chosen = page.getByLabel('Chosen entry')
    const button = page.getByRole('button', { name: 'Actions for payments' })
    const runbook = page.getByRole('menuitem', { name: 'Open runbook' })
    await expect(async () => {
      if (!(await runbook.isVisible())) await button.click()
      // A camera that still moves closes the menu again.
      await page.waitForTimeout(300)
      await expect(runbook).toBeFocused({ timeout: 200 })
    }).toPass()
    await expect(
      runbook.locator('[aria-hidden]').first().locator('svg, b')
    ).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitem', { name: 'Team' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(chosen).toHaveText('Told Customers')
    await expect(button).toBeFocused()

    // The same entry without the menu.
    await page
      .getByLabel('Services and their teams', { exact: true })
      .getByRole('listbox', { name: 'Nodes and edges' })
      .focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('r')
    await expect(chosen).toContainText('Runbook of')

    await page
      .getByLabel('Machines', { exact: true })
      .getByRole('listbox', { name: 'Nodes and edges' })
      .focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+F10')
    const change = page.getByLabel('Last change')
    await expect(change).toHaveText('Menu open')
    const menu = page.getByRole('dialog')
    await expect(menu).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(menu.getByRole('button', { name: /^Keep / })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect(change).toHaveText('Menu closed')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} popover`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const at = page.getByLabel('Popover at')
    await page.getByRole('button', { name: 'Point at the ledger' }).click()
    await expect(at).toHaveText('Ledger')
    const popover = page
      .getByRole('region', { name: 'Ledger', exact: true })
      .filter({ hasText: 'Finance' })
    await expect(popover).toBeVisible()
    await popover.getByRole('button', { name: 'Close popover' }).click()
    await expect(popover).toHaveCount(0)
    await expect(at).toHaveText('None')

    // From now on it belongs to the selected item again.
    const graph = page.locator('[aria-label="Services with a popover"]')
    await graph
      .getByRole('option', { name: 'Orders', exact: true })
      .dispatchEvent('click')
    await expect(at).toHaveText('Orders')
    await expect(
      graph.getByRole('region', { name: 'Orders', exact: true })
    ).toContainText('Shop')
    if (framework === 'svelte')
      await expect(
        page.getByRole('region', { name: 'Orders → Payments', exact: true })
      ).toBeVisible()
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} toolbar`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Services with a toolbar"]')
    const says = page.getByLabel('Toolbar says')
    const list = graph.getByRole('listbox')
    await list.focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    const toolbar = graph.getByRole('toolbar')
    await expect(toolbar).toBeVisible()
    await expect(toolbar).not.toContainText('services')
    await page.keyboard.press('Alt+F10')
    const restart = toolbar.getByRole('button', { name: 'Restart' })
    await expect(restart).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(says).toContainText('Restarted ')

    await page.getByRole('button', { name: 'Mark two services' }).click()
    await expect(toolbar).toHaveAttribute('aria-label', /^Change .*Ledger/)
    // Two services and the call between orders and payments.
    await expect(toolbar).toHaveText(/^\s*3 services/)
    await toolbar.getByRole('button', { name: 'More' }).click()
    await graph.getByRole('menuitem', { name: 'Leave' }).click()
    await expect(toolbar).toHaveCount(0)
    await expect(says).toHaveText('Closed')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} own edges with buttons`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Services with buttons on calls"]')
    const buttons = graph.getByRole('button', { name: /^Remove / })
    await expect(buttons).toHaveCount(3)
    const lines = graph.locator('svg path[stroke="#0f766e"]')
    await expect(lines).toHaveCount(3)
    const box = (await lines.first().boundingBox())!
    expect(box.width + box.height).toBeGreaterThan(20)
    await buttons.and(page.getByLabel('Remove orders to payments')).click()
    await expect(page.getByLabel('Removed calls')).toHaveText('orders-payments')
    await expect(buttons).toHaveCount(2)
    await expect(graph.locator('svg path[stroke-dasharray]')).toHaveCount(2)
    await expect(graph.getByRole('option')).not.toHaveCount(0)
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} changes between two versions`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(String(error)))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Services with changes', { exact: true })
    const panel = graph.getByRole('group', { name: 'Since last year' })
    const press = (name: string) =>
      page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByLabel('Changes found')).toHaveText(
      '1 new, 1 removed, 1 changed'
    )
    await press('Next of the changes')
    await expect(panel.getByRole('heading')).toHaveText('Payments data')
    await press('One change back')
    await expect(panel).toContainText('Shop → Orders')
    await press('How it was last year')
    await expect(panel.getByRole('button', { name: 'Before' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    // The list of the graph for screen readers has only what the graph shows.
    await expect(
      graph.getByRole('option', { name: 'Payments data', exact: true })
    ).toHaveCount(0)
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} path finder, history and description`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Connected services"]')
    const step = page.getByLabel('Current step')
    const press = (name: string) =>
      page.getByRole('button', { name, exact: true }).click()
    await expect(graph).toHaveAccessibleDescription('4 services with 4 calls')
    await expect(
      page.getByText('4 services with 4 calls').filter({ visible: true })
    ).toBeVisible()

    await press('From the web to the payments data')
    const finder = graph.getByRole('group', { name: 'How are they connected?' })
    await expect(finder).toContainText('3 steps')
    await expect(page.getByLabel('Path', { exact: true })).toHaveText(
      'web > orders > payments > payments-db'
    )
    await expect(step).toHaveText('Path from Web to Payments data')
    // It opens the closed group around the end.
    await finder.getByRole('button', { name: /^Payments data/ }).click()
    await expect(
      graph.getByRole('option', { name: 'Payments data', exact: true })
    ).toBeAttached()
    // The table shows what stays clear, and all calls once the path is closed.
    const calls = page.getByRole('grid', { name: 'Calls' })
    await expect(calls.getByRole('rowheader')).toHaveCount(3)
    await press('Close the path')
    await expect(finder).toHaveCount(0)
    await expect(calls.getByRole('rowheader')).toHaveCount(4)

    await press('Only around the web')
    await expect(graph).toHaveAccessibleDescription('2 services with 1 calls')
    await expect(step).toHaveText('Focused on Web')
    await press('Save and load the steps')
    await expect(step).toHaveText('Focused on Web')
    await press('Back, or forward again')
    await expect(step).toHaveText('Closed the path')
    await expect(
      graph.getByRole('option', { name: 'Payments data', exact: true })
    ).toBeAttached()
    // The app keeps the focus, and heard that it is gone.
    await press('Only around the web')
    await expect(graph).toHaveAccessibleDescription('2 services with 1 calls')
    await calls.getByRole('rowheader', { name: 'Web' }).click()
    await expect(
      calls.getByRole('row', { selected: true }).getByRole('rowheader')
    ).toHaveText('Web')

    const events = page.getByRole('group', { name: 'When it was called' })
    const inSight = page.getByLabel('Time in sight')
    await events.getByRole('button', { name: /^Web/ }).click()
    await expect(
      events.getByRole('row', { selected: true }).getByRole('rowheader')
    ).toContainText('Web')
    await press('Whole time or first morning')
    await expect(inSight).toHaveText('2026-03-02 to 2026-03-02, pinned: ')
    await events.getByRole('button', { name: 'Pin Web', exact: true }).click()
    await expect(inSight).toHaveText(/pinned: payments,web$/)
    await press('Whole time or first morning')
    await expect(inSight).toHaveText(/^2026-03-02 to 2026-03-03/)
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} answers questions about the graph`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Teams with questions"]')
    const panel = graph.getByRole('group', {
      name: 'Ask about the teams',
      exact: true
    })
    const question = panel.getByRole('combobox', {
      name: 'Ask about the teams'
    })
    const answer = page.getByLabel('Answer', { exact: true })
    await expect(question.locator(':checked')).toHaveText(
      'Who connects the teams?'
    )
    await expect(answer).toContainText('shortest routes')
    await expect(panel).toContainText('Exact · All 10 nodes')

    await page
      .getByRole('button', { name: 'Most people, or no question' })
      .click()
    await expect(answer).toContainText('how many other nodes')
    const first = panel.getByRole('listitem').first()
    await expect(first).toHaveText('Ben4')
    await first.getByRole('button').click()
    await expect(
      graph.getByRole('option', { name: /^Ben/, selected: true })
    ).toBeAttached()

    await page
      .getByRole('button', { name: 'Most people, or no question' })
      .click()
    await expect(answer).toHaveText('None')
    await question.selectOption({ label: 'Who connects the teams?' })
    await expect(answer).toContainText('shortest routes')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} finds more places like some nodes`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Teams to compare"]')
    const panel = graph.getByRole('group', { name: 'Find teams', exact: true })
    const places = page.getByLabel('Places', { exact: true })
    await page
      .getByRole('button', { name: 'Who also leads two people?' })
      .click()
    // Ada and Emil lead two, and Ben leads three.
    await expect(panel.getByRole('status')).toHaveText(
      '5 more places like this'
    )
    await expect(places).toHaveText('6 places')
    await panel.getByRole('button', { name: 'Next place' }).click()
    await expect(panel.getByRole('status')).toHaveText('Place 2 of 6')
    await panel.getByRole('listitem').first().getByRole('button').click()
    await expect(graph.getByRole('option', { selected: true })).toBeAttached()
    await page.getByRole('button', { name: 'Close the search' }).click()
    await expect(panel).toBeHidden()
    await expect(places).toHaveText('None')
    await graph.getByRole('button', { name: 'Find teams' }).click()
    await panel.getByRole('button', { name: 'Teams', exact: true }).click()
    await expect(places).toHaveText('3 places')
    expect(errors).toEqual([])
  })

for (const framework of ['svelte', 'angular'])
  test(`${framework} live data, selection, clicks and menus`, async ({
    page
  }) => {
    await page.goto(`/${framework}/building-blocks/`)
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true })
    const action = page.getByLabel('Last action')
    const graph = page.getByRole('region', { name: 'Live orders', exact: true })
    const canvas = graph.locator('canvas').first()
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!

    await button('Select orders').click()
    await button('Look closer').click()
    await button('Add mail').click()
    await expect(
      graph.getByRole('option', { name: /Mail/ }).first()
    ).toBeAttached()
    // The circle has a radius of 90, so its middle is empty.
    const middle = { x: box.width / 2, y: box.height / 2 }
    await canvas.click({ position: middle })
    await expect(action).toHaveText('Clicked the background')
    // The first node lies on the circle, above the middle or beside it.
    const spots = [
      [0, -135],
      [135, 0]
    ].map(([x, y]) => ({ x: middle.x + x!, y: middle.y + y! }))
    let hit = spots[0]!
    for (const spot of spots) {
      await canvas.click({ position: spot })
      hit = spot
      if (/Clicked shop/.test((await action.textContent()) ?? '')) break
    }
    await expect(action).toHaveText('Clicked shop')
    await canvas.click({ position: hit, button: 'right' })
    await expect(action).toHaveText('Menu for shop')
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} legend explains, highlights and hides`, async ({
    page
  }) => {
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Services by kind', { exact: true })
    const service = page.getByRole('button', { name: 'Service', exact: true })
    await expect(service).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page.getByRole('button', { name: 'Unknown', exact: true })
    ).toBeVisible()
    await service.scrollIntoViewIfNeeded()
    const image = () =>
      graph
        .locator('canvas')
        .first()
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    // Wait until the camera and the layout are done.
    let before = ''
    await expect(async () => {
      const last = before
      before = await image()
      expect(before).toBe(last)
    }).toPass()
    await service.hover()
    await expect.poll(image).not.toBe(before)
    await service.click()
    await expect(service).toHaveAttribute('aria-pressed', 'false')
    await page.mouse.move(0, 0)
    await expect.poll(image).not.toBe(before)
    await service.press('Enter')
    await service.blur()
    await expect.poll(image).toBe(before)
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} opens and closes the neighbors of a node`, async ({
    page
  }) => {
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Growing team', { exact: true })
    const opened = page.getByLabel('Opened nodes')
    await graph.scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: 'Show the people: Team +6' }).click()
    await expect(opened).toHaveText('team')
    // The other two come with the next request.
    await page
      .getByRole('button', { name: 'Show more neighbors: Team +2' })
      .press('Enter')
    await expect(
      page.getByRole('button', { name: 'Show more neighbors: Team' })
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Hide neighbors: Team' }).click()
    await expect(opened).toHaveText('None')
    await page.getByRole('button', { name: 'Show people' }).click()
    await expect(opened).toHaveText('team')
    await page.getByRole('button', { name: 'Hide people' }).click()
    await expect(opened).toHaveText('None')
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} draws several edges as one line`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Payments between accounts', { exact: true })
    const opened = page.getByLabel('Opened lines')
    await expect(opened).toHaveText('0')
    await page.getByRole('button', { name: 'Show each payment' }).click()
    await expect(opened).toHaveText('1')
    // The menu of the background merges them again, and selects all nodes.
    await graph.locator('canvas').click({
      button: 'right',
      position: { x: 20, y: 20 }
    })
    await expect(
      page.getByRole('menuitem', { name: 'Select all' })
    ).toBeVisible()
    await page.getByRole('menuitem', { name: 'Merge open lines again' }).click()
    await expect(opened).toHaveText('0')
    await page.getByRole('button', { name: 'Show each payment' }).click()
    await expect(opened).toHaveText('1')
    await page.getByRole('button', { name: 'Merge payments' }).click()
    await expect(opened).toHaveText('0')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} groups by a field and by selection`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.getByLabel('Halls', { exact: true })
    const picker = graph.getByRole('group', { name: 'Halls and load' })
    const field = picker.getByRole('combobox', { name: 'Group by' })
    const boxes = graph.getByRole('button').filter({ hasText: /^(−|\+\d+)$/ })
    const reported = page.getByLabel('Grouped by')
    await expect(field).toHaveValue('Hall')
    await expect(boxes).toHaveCount(2)
    await picker.getByRole('combobox', { name: 'Then by' }).selectOption('load')
    await expect(reported).toHaveText('Hall, load')
    await expect(boxes).toHaveCount(4)
    await page.getByRole('button', { name: 'Group by hall or load' }).click()
    await expect(reported).toHaveText('load')
    await expect(field).toHaveValue('load')
    await field.selectOption('')
    await expect(boxes).toHaveCount(0)

    const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
    await list.focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    // The nodes and the camera still move. That closes an open menu, and Enter
    // then reaches the graph and changes the selection.
    await pictureSettled(graph.locator('canvas').first())
    const group = page.getByRole('menuitem', { name: 'Group 2 selected' })
    const name = graph.getByRole('textbox', { name: 'Group name' })
    await page.keyboard.press('Shift+F10')
    await group.press('Enter')
    await expect(name).toBeFocused()
    await name.fill('Old')
    await name.press('Enter')
    await expect(boxes).toHaveCount(1)
    await expect(boxes).toHaveAccessibleName(/Old/)
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} notes on the graph`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Services with notes"]')
    const panel = graph.getByRole('group', { name: 'Team notes', exact: true })
    await expect(panel).toContainText('Risk · Orders · Mira · 2027')
    await page.getByRole('button', { name: 'Go to the first note' }).click()
    await expect(panel.locator('[aria-current]')).toContainText('Slow since')
    await page.getByRole('button', { name: 'Write about the shop' }).click()
    await panel.getByLabel('Text').fill('Needs a new photo')
    await panel.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByLabel('Notes', { exact: true })).toHaveText('3')
    await expect(panel).toContainText('Web · Ana')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} result list, and a click that hides a team`, async ({
    page
  }) => {
    await page.goto(`/${framework}/building-blocks/`)
    const list = page.getByRole('region', { name: 'People with a team' })
    const graph = page.getByLabel('Team to click', { exact: true })
    const chosen = page.getByLabel('Chosen people')
    const toggle = graph.getByRole('button', { name: /^Ada/ })
    const ben = list.getByRole('button', { name: 'Ben' })
    await expect(list.getByRole('button')).toHaveCount(4)
    await ben.click()
    await expect(chosen).toHaveText('Ben')

    // The node lies below its button, to the left.
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await toggle.scrollIntoViewIfNeeded()
    const box = (await toggle.boundingBox())!
    await ben.focus()
    await page.mouse.click(box.x - 7, box.y + 31)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(chosen).toHaveText('Ada')
    await expect(ben).toBeFocused()
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} layout picker`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Services with layouts"]')
    const panel = graph.getByRole('group', { name: 'Team layout', exact: true })
    const current = panel.locator('[aria-current]')
    await expect(current).toContainText('Rings')
    await panel.getByRole('button', { name: 'Top to bottom' }).click()
    await expect(current).toContainText('Top to bottom')
    await expect(page.getByLabel('Chosen layout')).toHaveText('top-down')
    await page.getByRole('button', { name: 'Line on or off' }).click()
    await expect(page.getByLabel('Chosen layout')).toHaveText('line')
    await page.getByRole('button', { name: 'Line on or off' }).click()
    await expect(current).toContainText('Original')
    await expect(page.getByLabel('Chosen layout')).toHaveText('original')
    expect(errors).toEqual([])
  })

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} saved views`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/building-blocks/`)
    const graph = page.locator('[aria-label="Services with views"]')
    const panel = graph.getByRole('group', { name: 'Team views', exact: true })
    await expect(graph.locator('canvas').first()).toBeVisible()
    await expect(async () => {
      await page.getByRole('button', { name: 'Save the morning' }).click()
      await expect(page.getByLabel('Saved views')).toHaveText('Morning', {
        timeout: 500
      })
    }).toPass()
    await panel.getByRole('button', { name: '+ Save view' }).click()
    await panel.getByLabel('Name').fill('Evening')
    await panel.getByLabel('Name').press('Enter')
    await expect(page.getByLabel('Saved views')).toHaveText('Morning, Evening')
    await expect(panel.locator('[aria-current]')).toHaveText('Evening')
    await page.getByRole('button', { name: 'Open the first view' }).click()
    await expect(panel.locator('[aria-current]')).toHaveText('Morning')
    await page.getByRole('button', { name: 'Keep the first view' }).click()
    await expect(page.getByLabel('Saved views')).toHaveText('Morning')
    expect(errors).toEqual([])
  })
