/* global DOMParser */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'

const id = 'selection-resize--scale-selected-rectangles'
export const selectionResizeId = id
export const selectionResizeTitle = 'Resize several nodes at once'

async function downloadSvg(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export committed SVG' }).click()
  ])
  assert.equal(download.suggestedFilename(), 'selection-resize.svg')
  return readFile(await download.path(), 'utf8')
}

async function edgeLines(page, svg) {
  return page.evaluate((text) => {
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml')
    const numbers = (text) =>
      (text?.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    return Array.from(
      xml.querySelectorAll('path[stroke="#4a6174"]'),
      (path) => {
        const line = numbers(path.getAttribute('d'))
        // The line stops inside its arrow, whose tip marks the port.
        const arrow = path.parentElement?.querySelector('polygon')
        return arrow
          ? [
              ...line.slice(0, -2),
              ...numbers(arrow.getAttribute('points')).slice(0, 2)
            ]
          : line
      }
    )
  }, svg)
}

export async function checkSelectionResize(page, { touch = false } = {}) {
  const handle = page.getByRole('button', {
    name: 'Scale frame from bottom right'
  })
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  const redo = page.getByRole('button', { name: 'Redo', exact: true })
  const status = page.getByRole('status', { name: 'Selection resize result' })
  const graph = page.getByRole('region', { name: 'Selection resize canvas' })
  const read = async () =>
    JSON.parse(await page.getByLabel('Resize records').textContent())
  const children = (state) =>
    state.nodes.filter(({ size }) => size !== undefined)
  const activate = (locator) => (touch ? locator.tap() : locator.click())

  await expect(
    page.getByRole('heading', { name: selectionResizeTitle, level: 1 })
  ).toBeVisible()
  await expect(handle).toBeVisible()
  await expect(undo).toBeDisabled()
  // The records appear one update after the graph.
  await expect(page.getByLabel('Resize records')).not.toBeEmpty()
  const initial = await read()
  const beforeSvg = await downloadSvg(page)
  const initialLines = await edgeLines(page, beforeSvg)
  const size = await graph.boundingBox()
  const screen = (x, y) => [
    size.width / 2 + 0.76 * x,
    size.height / 2 + 0.76 * y
  ]
  const checkPorts = (lines, scale) => {
    const at = (x, y) =>
      screen(-120 + (x + 120) * scale, -54 + (y + 54) * scale)
    const expectedLine = [...at(-56, -44), ...at(7, 35.5)]
    assert.ok(
      lines.some(
        (line) =>
          line.length >= 4 &&
          [...line.slice(0, 2), ...line.slice(-2)].every(
            (coordinate, index) =>
              Math.abs(coordinate - expectedLine[index]) < 0.12
          )
      ),
      'Expected a port-to-port line at ' +
        expectedLine +
        ', got ' +
        JSON.stringify(lines)
    )
  }
  checkPorts(initialLines, 1)

  await activate(handle)
  await expect(status).toHaveText('The selection is unchanged.')
  await expect(undo).toBeDisabled()

  await handle.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(status).toHaveText('Preview at 80%.')
  assert.deepEqual((await read()).nodes, initial.nodes)
  assert.equal((await read()).draft.bodies[1].height, 40)
  assert.equal(await downloadSvg(page), beforeSvg)
  await handle.focus()
  await page.keyboard.press('Escape')
  await expect(status).toHaveText('Preview cancelled.')
  await expect(undo).toBeDisabled()
  assert.equal((await read()).version, initial.version)

  const cdp = touch ? await page.context().newCDPSession(page) : null
  const pointerDown = async (x, y) => {
    if (cdp)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y }]
      })
    else {
      await page.mouse.move(x, y)
      await page.mouse.down()
    }
  }
  const pointerMove = async (x, y) => {
    if (cdp)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y }]
      })
    else await page.mouse.move(x, y, { steps: 5 })
  }
  const pointerUp = async () => {
    if (cdp)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
    else await page.mouse.up()
  }
  const drag = async () => {
    await handle.scrollIntoViewIfNeeded()
    const box = await handle.boundingBox()
    const x = box.x + 17
    const y = box.y + 15
    await pointerDown(x, y)
    await pointerMove(x + 55, y + 35)
    await expect(status).toHaveText('Preview at 140%.')
  }

  await drag()
  assert.deepEqual((await read()).nodes, initial.nodes)
  await page.keyboard.press('Escape')
  await pointerUp()
  await expect(status).toHaveText('Preview cancelled.')
  assert.equal((await read()).batches, initial.batches)

  if (cdp) {
    await drag()
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchCancel',
      touchPoints: []
    })
    await expect(status).toHaveText('Preview cancelled.')
    assert.equal((await read()).batches, initial.batches)
  }

  await drag()
  await pointerUp()
  await expect(status).toHaveText('Scaled the selection in one edit.')
  const scaled = await read()
  assert.equal(scaled.batches, initial.batches + 1)
  assert.equal(scaled.version, initial.version + 1)
  assert.equal(scaled.undoCount, 1)
  assert.equal(children(scaled)[0].size.height, 56)
  assert.deepEqual(scaled.edges, initial.edges)
  assert.deepEqual(scaled.frame.anchor, initial.frame.anchor)
  const afterSvg = await downloadSvg(page)
  assert.notEqual(afterSvg, beforeSvg)
  checkPorts(await edgeLines(page, afterSvg), 1.4)

  // Pick a world point inside the resized Relay and outside its old bounds.
  await graph.scrollIntoViewIfNeeded()
  const graphBox = await graph.boundingBox()
  const [pickX, pickY] = screen(80, 44)
  if (touch) await page.touchscreen.tap(graphBox.x + pickX, graphBox.y + pickY)
  else await page.mouse.click(graphBox.x + pickX, graphBox.y + pickY)
  await expect(
    page.getByRole('checkbox', { name: 'Relay', exact: true })
  ).not.toBeChecked()
  await expect(handle).toBeHidden()
  await activate(page.getByRole('checkbox', { name: 'Relay', exact: true }))
  await expect(handle).toBeVisible()

  await activate(undo)
  await expect(status).toHaveText('Undid the selection resize.')
  assert.deepEqual((await read()).nodes, initial.nodes)
  await activate(redo)
  await expect(status).toHaveText('Redid the selection resize.')
  assert.deepEqual((await read()).nodes, scaled.nodes)
  await activate(undo)

  await handle.focus()
  await page.keyboard.press('ArrowRight')
  const beforeHost = await read()
  await activate(page.getByRole('button', { name: 'Simulate a host move' }))
  await handle.focus()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('The graph changed. Start a new preview.')
  const afterHost = await read()
  assert.deepEqual(children(afterHost), children(initial))
  assert.equal(afterHost.undoCount, beforeHost.undoCount)
  assert.deepEqual(afterHost.nodes.find((n) => n.id === 'fixed').position, {
    x: 105,
    y: -52
  })

  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Scaled the selection in one edit.')
  assert.equal((await read()).undoCount, 1)
  await cdp?.detach()
}
