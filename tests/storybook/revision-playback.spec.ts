import { expect, test, type Locator, type Page } from '@playwright/test'
import type { RevisionPlaybackState } from '../../apps/storybook/src/recipes/revision-playback'

const story =
  '/storybook/iframe.html?id=revision-playback--play-revisions&viewMode=story'
const graph = (page: Page) =>
  page.getByRole('region', { name: 'Revision graph' })
const revision = (page: Page) =>
  page.getByRole('combobox', { name: 'Revision', exact: true })
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const exits = (page: Page) =>
  graph(page).locator('[data-graphora-layer="revision-exits"] svg')
type Readout = Pick<
  RevisionPlaybackState,
  'camera' | 'selection' | 'version' | 'nodes' | 'edges'
>

async function open(page: Page) {
  await page.goto(story)
  await expect(revision(page)).toBeEnabled()
  await page.getByText('Inspect camera, selection and source records').click()
}

async function readout(page: Page): Promise<Readout> {
  return JSON.parse(
    await page.locator('pre[aria-label="Revision state"]').innerText()
  )
}

async function graphPixel(page: Page, x: number, y: number) {
  return await graph(page)
    .locator('canvas')
    .evaluate(
      (canvas: HTMLCanvasElement, { x, y }) => {
        const px = Math.round(
          canvas.width / 2 + (x * canvas.width) / canvas.clientWidth
        )
        const py = Math.round(
          canvas.height / 2 + (y * canvas.height) / canvas.clientHeight
        )
        return Array.from(
          canvas.getContext('2d')!.getImageData(px, py, 1, 1).data
        )
      },
      { x, y }
    )
}

async function graphPoint(page: Page, position: { x: number; y: number }) {
  const canvas = graph(page).locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('The graph must be visible.')
  const { center, zoom } = (await readout(page)).camera
  return {
    x: box.x + box.width / 2 + (position.x - center.x) * zoom,
    y: box.y + box.height / 2 + (position.y - center.y) * zoom
  }
}

async function tabTo(page: Page, target: Locator, key = 'Tab') {
  for (let tab = 0; tab < 12; tab++) {
    await page.keyboard.press(key)
    if (
      await target.evaluate((item) => item.ownerDocument.activeElement === item)
    )
      break
  }
  await expect(target).toBeFocused()
}

async function startKeyboardPlayback(page: Page, record: Locator) {
  await page.clock.install({ time: Date.UTC(2026, 0, 1) })
  await open(page)
  await page.clock.pauseAt(Date.UTC(2026, 0, 1, 0, 1))
  await revision(page).selectOption('1')
  await button(page, 'Play').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Pause')).toBeFocused()
  await tabTo(page, record)
  await page.keyboard.press('Enter')
  await expect(record).toHaveAttribute('aria-pressed', 'true')
}

async function jumpToRevisions(page: Page, revisions: string[]) {
  await revision(page).evaluate((select: HTMLSelectElement, values) => {
    for (const value of values) {
      select.value = value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, revisions)
}

test('revision-playback preserves dragged positions, camera and current selection across rapid jumps', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page)
  const initial = await readout(page)
  const archive = { x: 0, y: 76 }
  const point = await graphPoint(page, archive)
  await page.mouse.move(point.x, point.y)
  await page.mouse.wheel(0, -125)
  await expect
    .poll(async () => (await readout(page)).camera.zoom)
    .toBeGreaterThan(initial.camera.zoom)

  const start = await graphPoint(page, archive)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x - 44, start.y + 20, { steps: 6 })
  await page.mouse.up()
  // A slow browser draws the last step of the drag after the button is up.
  const { zoom } = (await readout(page)).camera
  await expect
    .poll(
      async () =>
        (await readout(page)).nodes.find((node) => node.id === 'archive')
          ?.position.x
    )
    .toBeCloseTo(archive.x - 44 / zoom, 3)
  const dragged = await readout(page)
  const movedArchive = dragged.nodes.find(
    (node) => node.id === 'archive'
  )?.position
  expect(movedArchive).not.toEqual(archive)
  if (!movedArchive) throw new Error('The dragged Archive must be present.')
  expect(dragged.camera.center).not.toEqual(initial.camera.center)

  await button(page, 'Node Archive archive').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Node Archive archive')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await button(page, 'Next revision').focus()
  await page.keyboard.press('Enter')
  await expect(revision(page)).toHaveValue('1')
  expect((await readout(page)).selection).toMatchObject({
    selectedNodeIds: ['archive'],
    focusedNodeId: 'archive'
  })
  await page.keyboard.press('Enter')
  await expect(revision(page)).toHaveValue('2')
  await expect(page.getByRole('region', { name: '− Removed' })).toContainText(
    'Node Archive'
  )
  await expect(page.getByRole('region', { name: '+ Added' })).toContainText(
    'Edge enqueues'
  )
  expect((await readout(page)).selection).toMatchObject({
    selectedNodeIds: [],
    focusedNodeId: null
  })
  expect((await readout(page)).edges).toContainEqual({
    id: 'writes',
    source: 'worker',
    target: 'ledger'
  })

  // A removed Canvas item cannot take a click or replace current intent.
  const formerArchive = await graphPoint(page, movedArchive)
  await page.mouse.click(formerArchive.x, formerArchive.y)
  expect((await readout(page)).selection.selectedNodeIds).toEqual([])
  await button(page, 'Node Gateway gateway').click()
  await jumpToRevisions(page, ['3', '1', '2', '3'])
  await expect(revision(page)).toHaveValue('3')
  await expect(exits(page).locator('[data-record-id="archive"]')).toHaveCount(0)
  const last = await readout(page)
  expect(last.camera).toEqual(dragged.camera)
  expect(last.selection).toMatchObject({
    selectedNodeIds: ['gateway'],
    focusedNodeId: 'gateway'
  })
  expect(last.nodes.find((node) => node.id === 'archive')).toEqual(
    dragged.nodes.find((node) => node.id === 'archive')
  )
  expect(last.nodes.find((node) => node.id === 'gateway')).toEqual(
    initial.nodes.find((node) => node.id === 'gateway')
  )
  expect(last.edges).toContainEqual({
    id: 'writes',
    source: 'worker',
    target: 'ledger'
  })

  await button(page, 'Previous revision').click()
  await expect(revision(page)).toHaveValue('2')
  expect((await readout(page)).camera).toEqual(dragged.camera)
  await button(page, 'Reset').click()
  await expect(revision(page)).toHaveValue('0')
  const reset = await readout(page)
  expect(reset).toMatchObject({
    camera: initial.camera,
    selection: initial.selection
  })
  expect(reset.nodes).toEqual(expect.arrayContaining(initial.nodes))
  expect(reset.nodes).toHaveLength(initial.nodes.length)
  expect(reset.edges).toEqual(initial.edges)
  expect(errors).toEqual([])
})

test('revision-playback pauses the sequence and clears exit marks on pause and reset', async ({
  page
}) => {
  await page.clock.install({ time: Date.UTC(2026, 0, 1) })
  await open(page)
  await page.clock.pauseAt(Date.UTC(2026, 0, 1, 0, 1))
  const gatewayFill = await graphPixel(page, -152, -62)
  await revision(page).selectOption('1')
  await page.clock.runFor(32)
  const startFill = await graphPixel(page, 152, 76)
  await page.clock.runFor(190)
  const midFill = await graphPixel(page, 152, 76)
  await page.clock.runFor(250)
  const endFill = await graphPixel(page, 152, 76)
  expect(startFill).toEqual(gatewayFill)
  expect(midFill).not.toEqual(startFill)
  expect(midFill).not.toEqual(endFill)
  expect(endFill).toEqual([169, 223, 206, 255])
  expect(await graphPixel(page, -152, -62)).toEqual(gatewayFill)

  // The native SVG animation uses the document timeline, independently of
  // Playwright's paused JS clock. Hold the live exit until the Pause click.
  await exits(page).evaluate((svg) => {
    const observer = new MutationObserver(() => {
      const animations = svg.getAnimations()
      if (!animations.length) return
      for (const animation of animations) animation.pause()
      observer.disconnect()
    })
    observer.observe(svg, { childList: true })
  })
  await button(page, 'Play').press('Enter')
  await expect(button(page, 'Pause')).toBeEnabled()
  await page.clock.runFor(1400)
  await expect(revision(page)).toHaveValue('2')
  await expect(exits(page).locator('[data-record-id="archive"]')).toHaveCount(1)
  expect(await exits(page).evaluate((svg) => svg.getAnimations().length)).toBe(
    1
  )

  await button(page, 'Pause').press('Enter')
  await expect(exits(page).locator('[data-record-id]')).toHaveCount(0)
  await page.clock.runFor(4200)
  await expect(revision(page)).toHaveValue('2')
  await expect(page.getByRole('status')).toHaveText(/Paused/)
  await button(page, 'Play').press('Enter')
  await page.clock.runFor(1400)
  await expect(revision(page)).toHaveValue('3')
  await expect(button(page, 'Play')).toBeDisabled()

  await revision(page).selectOption('2')
  await button(page, 'Play').press('Enter')
  await button(page, 'Reset').press('Enter')
  await page.clock.runFor(4200)
  await expect(revision(page)).toHaveValue('0')
  await expect(exits(page).locator('[data-record-id]')).toHaveCount(0)
  await expect(button(page, 'Previous revision')).toBeDisabled()
})

test('revision-playback keeps real keyboard focus across reclassification and rapid jumps', async ({
  page
}) => {
  await startKeyboardPlayback(page, button(page, 'Node Worker worker'))
  await page.clock.runFor(1400)
  await expect(revision(page)).toHaveValue('2')
  const changed = page.getByRole('region', { name: '~ Changed' })
  const changedWorker = changed.getByRole('button', {
    name: 'Node Write worker worker'
  })
  await expect(changedWorker).toHaveAttribute('aria-pressed', 'true')
  expect((await readout(page)).selection).toMatchObject({
    focusedNodeId: 'worker',
    selectedNodeIds: ['worker']
  })
  await expect(changedWorker).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    changed.getByRole('button', { name: 'Edge writes writes' })
  ).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(changedWorker).toBeFocused()

  await jumpToRevisions(page, ['3', '1', '2', '3'])
  await expect(revision(page)).toHaveValue('3')
  await expect(
    page.getByRole('region', { name: '= Unchanged' }).getByRole('button', {
      name: 'Node Write worker worker'
    })
  ).toBeFocused()

  await tabTo(page, graph(page), 'Shift+Tab')
  await jumpToRevisions(page, ['1', '2'])
  await expect(revision(page)).toHaveValue('2')
  await expect(changedWorker).toHaveAttribute('aria-pressed', 'true')
  await expect(graph(page)).toBeFocused()
})

test('revision-playback moves real keyboard focus to the changes heading when a record leaves', async ({
  page
}) => {
  await startKeyboardPlayback(page, button(page, 'Node Archive archive'))
  await page.clock.runFor(1400)
  await expect(revision(page)).toHaveValue('2')
  await expect(
    page.getByRole('heading', { name: 'Changes since the previous view' })
  ).toBeFocused()
  expect((await readout(page)).selection).toMatchObject({
    focusedNodeId: null,
    selectedNodeIds: []
  })
  await page.keyboard.press('Tab')
  const queue = button(page, 'Node Queue queue')
  await expect(queue).toBeFocused()

  await page.clock.runFor(1400)
  await expect(revision(page)).toHaveValue('3')
  await expect(queue).toBeFocused()
  await expect(button(page, 'Node Archive archive')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  expect((await readout(page)).selection).toMatchObject({
    focusedNodeId: null,
    selectedNodeIds: []
  })
})

test('revision-playback keeps a readable diff with reduced motion and forced colors', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
  await open(page)
  const preference = page.getByRole('checkbox', { name: /Reduce motion/ })
  await expect(preference).toBeChecked()
  await expect(preference).toBeDisabled()

  await revision(page).selectOption('2')
  await expect(exits(page).locator('[data-record-id]')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '+ Added' })).toContainText(
    'Node Queue'
  )
  await expect(page.getByRole('region', { name: '− Removed' })).toContainText(
    'Node Archive'
  )
  await expect(page.getByRole('region', { name: '~ Changed' })).toContainText(
    'Edge writes writes (target)'
  )
  await expect(page.getByRole('region', { name: '= Unchanged' })).toContainText(
    'Node Gateway'
  )
  await expect(button(page, 'Node Archive archive')).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(preference).toBeEnabled()
  await expect(preference).not.toBeChecked()
  await preference.check()
  await revision(page).selectOption('3')
  await expect(exits(page).locator('[data-record-id]')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '− Removed' })).toContainText(
    'Node Cache'
  )
  await page.getByText('Copyable example').click()
  await expect(page.getByRole('button', { name: 'Copy code' })).toBeVisible()
  await expect(page.getByRole('main').locator('pre code')).toContainText(
    'reconcileGraph(engine.store'
  )
})
