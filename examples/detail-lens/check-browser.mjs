/* global document, window, PageTransitionEvent */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'

async function readDownload(page, button, name) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button.click()
  ])
  assert.equal(download.suggestedFilename(), name)
  return readFile(await download.path())
}

export async function checkDetailLens(page, touch) {
  const main = page.locator('#overview-surface canvas')
  const lens = page.locator('#lens-surface canvas')
  const panel = page.getByRole('region', { name: 'Detail lens' })
  const toggle = page.getByRole('button', { name: 'Open detail lens' })
  const close = page.getByRole('button', { name: 'Close detail lens' })
  const picker = page.getByLabel('Focus node')
  const selected = page.getByLabel('Main selection')
  const camera = page.getByLabel('Main camera')
  const routes = page.locator('#routes li')
  const overviewSvg = page.getByRole('button', { name: 'Overview SVG' })
  const activate = (locator) => (touch ? locator.tap() : locator.click())
  const rect = (locator) =>
    locator.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + window.scrollX, y: y + window.scrollY, width, height }
    })
  const routeAnswer = [
    'Intake sends to Relay East',
    'Relay West sends to Intake'
  ]

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Inspect a route with the detail lens'
  )
  await expect(main).toHaveCount(1)
  await expect(lens).toHaveCount(0)
  await expect(toggle).toBeDisabled()
  await picker.focus()
  await page.keyboard.press('ArrowDown')
  await expect(selected).toHaveText('Intake · ID intake')
  await expect(routes).toHaveText(routeAnswer)

  // Solve the same route task with and without the lens. Compare the actual
  // overview export to detect camera, position, selection or layout changes.
  const initialSvg = (
    await readDownload(page, overviewSvg, 'overview.svg')
  ).toString()
  assert.match(initialSvg, /Relay East/)
  assert.match(initialSvg, /Archive/)
  const mainRect = await rect(main)
  const initialCamera = await camera.textContent()
  if (touch) await toggle.tap()
  else {
    await toggle.focus()
    await page.keyboard.press('Enter')
  }
  await expect(panel).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Detail lens', exact: true })
  ).toBeFocused()
  await expect(routes).toHaveText(routeAnswer)
  await expect(page.locator('#lens-status')).toContainText(
    'Intake · ID intake · 1.65×'
  )
  const lensRect = await rect(lens)
  assert.deepEqual(await rect(main), mainRect)
  assert.ok(
    mainRect.y + mainRect.height <= lensRect.y ||
      mainRect.x + mainRect.width <= lensRect.x
  )
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    )
  )
  const lensImage = (
    await readDownload(
      page,
      page.getByRole('button', { name: 'Lens SVG' }),
      'lens.svg'
    )
  ).toString()
  assert.match(lensImage, /<svg/)
  assert.match(lensImage, /Relay East/)
  assert.match(lensImage, /Relay West/)
  assert.equal((lensImage.match(/<polygon\b/g) ?? []).length, 2)
  assert.doesNotMatch(
    lensImage,
    /Archive|Focus node|Direct routes for the focused node/
  )
  const png = await readDownload(
    page,
    page.getByRole('button', { name: 'Lens PNG' }),
    'lens.png'
  )
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual(
    [png.readUInt32BE(16), png.readUInt32BE(20)],
    [Math.round(lensRect.width), Math.round(lensRect.height)]
  )
  await activate(page.getByRole('button', { name: 'Increase lens zoom' }))
  await expect(page.locator('#lens-status')).toContainText('2.10×')
  const zoomedLensSvg = (
    await readDownload(
      page,
      page.getByRole('button', { name: 'Lens SVG' }),
      'lens.svg'
    )
  ).toString()
  assert.notEqual(zoomedLensSvg, lensImage)
  await expect(camera).toHaveText(initialCamera)
  assert.equal(
    (await readDownload(page, overviewSvg, 'overview.svg')).toString(),
    initialSvg
  )

  // Tap/click detail pixels. There is no second hit target or feedback into picking.
  await lens.scrollIntoViewIfNeeded()
  const local = await lens.boundingBox()
  const lensPoint = [local.x + local.width / 2, local.y + local.height / 2]
  if (touch) await page.touchscreen.tap(...lensPoint)
  else await page.mouse.click(...lensPoint)
  await expect(selected).toHaveText('Intake · ID intake')

  // Pick Relay East by its original world coordinates in the live main Canvas.
  await main.scrollIntoViewIfNeeded()
  const overview = await main.boundingBox()
  const eastPoint = [
    overview.x + overview.width / 2 + 11,
    overview.y + overview.height / 2 - 33
  ]
  if (touch) await page.touchscreen.tap(...eastPoint)
  else await page.mouse.click(...eastPoint)
  await expect(selected).toHaveText('Relay East · ID relay-east')
  await expect(page.locator('#lens-status')).toContainText(
    'Relay East · ID relay-east · 2.10×'
  )
  await activate(page.getByRole('checkbox', { name: 'Hide Relay East' }))
  await expect(selected).toHaveText('No node selected.')
  await expect(page.locator('#lens-status')).toContainText(
    'focused node is unavailable'
  )
  await expect(page.getByRole('button', { name: 'Lens SVG' })).toBeDisabled()
  await expect(routes).toHaveText(['No visible direct routes.'])
  await close.focus()
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await expect(lens).toHaveCount(0)

  await picker.focus()
  await page.keyboard.press('ArrowDown')
  await expect(selected).toHaveText('Intake · ID intake')
  await expect(routes).toHaveText(['Relay West sends to Intake'])
  await activate(toggle)
  await expect(page.locator('#lens-status')).toContainText(
    '1.65× · Direct routes: 1'
  )
  await activate(page.getByRole('button', { name: 'Zoom overview' }))
  await expect(camera).toContainText('1.25×')
  await expect(page.locator('#lens-status')).toContainText('1.65×')
  if (touch) await close.tap()
  else {
    await close.focus()
    await page.keyboard.press('Escape')
  }
  await expect(toggle).toBeFocused()
  await expect(lens).toHaveCount(0)
  await expect(camera).toContainText('1.25×')
  await expect(selected).toHaveText('Intake · ID intake')
  await activate(toggle)
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
  })
  await expect(lens).toHaveCount(1)
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  )
  await expect(page.locator('canvas')).toHaveCount(0)

  // Run the built entry again on the same form after its pagehide disposer.
  // The checked host control survives while the two engine instances do not.
  const filter = page.getByRole('checkbox', { name: 'Hide Relay East' })
  await expect(filter).toBeChecked()
  await page.evaluate(async () => {
    const entry = document.querySelector('script[type="module"][src]')
    const url = new window.URL(entry.src)
    url.searchParams.set('remount', '1')
    await import(url.href)
  })
  await expect(main).toHaveCount(1)
  await expect(filter).toBeChecked()
  await expect(picker.locator('option[value="relay-east"]')).toHaveCount(0)
  await picker.selectOption('intake')
  await expect(routes).toHaveText(['Relay West sends to Intake'])
  await activate(toggle)
  const remountedCamera = await camera.textContent()
  await expect(page.locator('#lens-status')).toContainText('Direct routes: 1')
  await activate(filter)
  await expect(picker.locator('option[value="relay-east"]')).toHaveCount(1)
  await expect(routes).toHaveText(routeAnswer)
  await expect(page.locator('#lens-status')).toContainText('Direct routes: 2')
  await activate(filter)
  await expect(picker.locator('option[value="relay-east"]')).toHaveCount(0)
  await expect(routes).toHaveText(['Relay West sends to Intake'])
  await expect(page.locator('#lens-status')).toContainText('Direct routes: 1')
  await expect(camera).toHaveText(remountedCamera)
  await expect(selected).toHaveText('Intake · ID intake')
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  )
  await expect(page.locator('canvas')).toHaveCount(0)
}
