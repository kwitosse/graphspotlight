import { expect, test } from '@playwright/test'

test('neighborhood view navigates the main graph without feedback and returns focus', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/performance/neighborhood-view/?nodes=600')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })

  // Keyboard: choose an anchor and open the side view.
  await page.locator('#anchor').selectOption({ label: 'Node 0' })
  const openButton = page.locator('#open')
  await openButton.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#neighborhood')).toBeVisible()
  await expect(page.locator('#neighborhood-title')).toBeFocused()
  await expect(graph).toHaveAttribute('data-neighborhood', 'ready')
  await expect(page.locator('#summary')).toContainText('predecessors')
  const opened = await page.evaluate(() => {
    const { main, state } = window.__graphoraNeighborhood!
    const s = state()
    return {
      builds: s.builds,
      items: s.view!.items.map((item) => item.id),
      focused: main.getInteractionState().focusedNodeId,
      highlighted: main.getInteractionState().highlightedNodeIds.length
    }
  })
  expect(opened.focused).toBe('node-00000')
  expect(opened.highlighted).toBe(opened.items.length)

  // Activate a member from the result list: main graph selects and centers it,
  // the side view keeps its anchor and is not rebuilt.
  const row = page.locator('#side-results li button').nth(1)
  const targetLabel = await row.textContent()
  await row.click()
  const activated = await page.evaluate(() => {
    const { main, side, state } = window.__graphoraNeighborhood!
    const s = state()
    const node = main.store.getNode(s.activatedId!)!
    const viewport = main.getViewport()
    return {
      anchorId: s.anchorId,
      activatedId: s.activatedId,
      builds: s.builds,
      selected: main.getInteractionState().selectedNodeIds,
      sideSelected: side()!.getInteractionState().selectedNodeIds,
      centered:
        Math.abs(viewport.center.x - node.position!.x) < 1e-6 &&
        Math.abs(viewport.center.y - node.position!.y) < 1e-6
    }
  })
  expect(activated.anchorId).toBe('node-00000')
  expect(String(activated.activatedId)).toBe(targetLabel)
  expect(activated.selected).toEqual([activated.activatedId])
  expect(activated.sideSelected).toEqual([activated.activatedId])
  expect(activated.centered).toBe(true)
  expect(activated.builds).toBe(opened.builds)

  // Clicking a node in the side canvas also activates by original id.
  const sidePoint = await page.evaluate(() => {
    const { side, state } = window.__graphoraNeighborhood!
    const engine = side()!
    const target = state().view!.items.at(-1)!
    const node = engine.store.getNode(target.id)!
    const viewport = engine.getViewport()
    return {
      id: target.id,
      x:
        (node.position!.x - viewport.center.x) * viewport.zoom +
        viewport.width / 2,
      y:
        (node.position!.y - viewport.center.y) * viewport.zoom +
        viewport.height / 2
    }
  })
  await page.locator('#side-graph').click({ position: sidePoint })
  await expect
    .poll(() =>
      page.evaluate(() => window.__graphoraNeighborhood!.state().activatedId)
    )
    .toBe(sidePoint.id)

  // Truncation hint with a small budget.
  await page.locator('#max-nodes').fill('3')
  await page.locator('#max-nodes').dispatchEvent('change')
  await expect(page.locator('#summary')).toContainText('Truncated at 3 nodes')
  await expect(page.locator('#neighborhood')).toHaveAttribute(
    'data-truncated',
    'true'
  )

  // Source changes refresh in place; removing the anchor is an explained error.
  await page.locator('#remove-anchor').click()
  await expect(graph).toHaveAttribute('data-neighborhood', 'error')
  await expect(page.locator('#summary')).toContainText(
    'no longer in the source graph'
  )

  // Escape closes and returns focus to the trigger.
  await page.locator('#neighborhood-title').focus()
  await page.keyboard.press('Escape')
  await expect(page.locator('#neighborhood')).toBeHidden()
  await expect(openButton).toBeFocused()
  await expect(graph).toHaveAttribute('data-neighborhood', 'closed')
  expect(errors).toEqual([])
})
