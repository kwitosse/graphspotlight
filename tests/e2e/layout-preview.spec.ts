import { expect, test, type Page } from '@playwright/test'

const read = (page: Page, name: string) =>
  page.locator('#graph').getAttribute(`data-${name}`)
async function open(page: Page, kind: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/${kind}/layout-updates/`)
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-preview-status',
    'idle'
  )
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-placement',
    'applied'
  )
  await page
    .getByText('Try an arrangement before applying it', { exact: true })
    .click()
}
async function preview(page: Page) {
  await page
    .getByRole('button', { name: 'Preview arrangement', exact: true })
    .click()
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-preview-status',
    'preview'
  )
}
async function previewNode(page: Page) {
  const nodes = JSON.parse((await read(page, 'preview-positions'))!) as Array<{
    id: string
    position: { x: number; y: number }
  }>
  const node = nodes.find((n) => n.id === 'cache')!
  const camera = JSON.parse((await read(page, 'camera'))!) as {
    width: number
    height: number
    zoom: number
    center: { x: number; y: number }
  }
  await page.locator('#graph canvas').scrollIntoViewIfNeeded()
  const rect = (await page.locator('#graph canvas').boundingBox())!
  return {
    node,
    x:
      rect.x +
      camera.width / 2 +
      (node.position.x - camera.center.x) * camera.zoom,
    y:
      rect.y +
      camera.height / 2 +
      (node.position.y - camera.center.y) * camera.zoom
  }
}
for (const kind of ['vanilla', 'react']) {
  test(`${kind}: preview, real click/details/export, discard, atomic apply and position-only restore`, async ({
    page
  }, info) => {
    await open(page, kind)
    const restore = page.getByRole('button', {
      name: 'Restore previous arrangement',
      exact: true
    })
    const restoreReason =
      'Apply an arrangement before restoring its previous positions.'
    const restoreHelp = page.getByText(restoreReason, { exact: true })
    await expect(restore).toBeDisabled()
    await expect(restoreHelp).toBeVisible()
    await expect(restore).toHaveAccessibleDescription(restoreReason)
    const source = await read(page, 'node-positions'),
      version = await read(page, 'source-version'),
      camera = await read(page, 'camera'),
      commits = Number(await read(page, 'position-commits'))
    await preview(page)
    expect(await read(page, 'node-positions')).toBe(source)
    expect(await read(page, 'source-version')).toBe(version)
    expect(await read(page, 'camera')).toBe(camera)
    const picked = await previewNode(page)
    await page.mouse.click(picked.x, picked.y)
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'preview'
    )
    expect(await read(page, 'source-version')).toBe(version)
    expect(JSON.parse((await read(page, 'preview-picked'))!)).toMatchObject({
      id: 'cache',
      position: picked.node.position
    })
    await expect(page.locator('[data-preview-details]')).toContainText(
      'preview'
    )
    const download = page.waitForEvent('download')
    await page
      .getByRole('button', { name: 'Export shown SVG', exact: true })
      .click()
    expect((await download).suggestedFilename()).toMatch(/preview-\d+\.svg$/)
    expect(await read(page, 'preview-export-svg')).toContain(
      '<metadata>Graphora arrangement preview-'
    )
    await info.attach(`${kind}-preview.svg`, {
      body: (await read(page, 'preview-export-svg'))!,
      contentType: 'image/svg+xml'
    })
    await info.attach(`${kind}-preview.png`, {
      body: await page.locator('#graph').screenshot(),
      contentType: 'image/png'
    })
    await page
      .getByRole('button', { name: 'Discard preview', exact: true })
      .click()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'discarded'
    )
    await expect(restore).toBeDisabled()
    await expect(restoreHelp).toBeVisible()
    expect(await read(page, 'node-positions')).toBe(source)
    await preview(page)
    await page
      .getByRole('button', { name: 'Apply arrangement', exact: true })
      .click()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'applied'
    )
    expect(Number(await read(page, 'position-commits'))).toBe(commits + 1)
    expect(await read(page, 'node-positions')).not.toBe(source)
    expect(await read(page, 'camera')).toBe(camera)
    await expect(restore).toBeEnabled()
    await expect(restoreHelp).toBeHidden()
    await expect(restore).toHaveAccessibleDescription('')
    await restore.focus()
    await expect(restore).toBeFocused()
    await restore.press('Enter')
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'restored'
    )
    await expect(restore).toBeDisabled()
    await expect(restoreHelp).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Preview arrangement', exact: true })
    ).toBeFocused()
    expect(await read(page, 'node-positions')).toBe(source)

    await preview(page)
    await page
      .getByRole('button', { name: 'Apply arrangement', exact: true })
      .click()
    await expect(restore).toBeEnabled()
    const fit = page.getByRole('button', {
      name: 'Fit shown arrangement',
      exact: true
    })
    await fit.focus()
    // A programmatic activation does not move focus to Restore.
    await restore.evaluate((button: HTMLButtonElement) => button.click())
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'restored'
    )
    await expect(fit).toBeFocused()
    expect(await read(page, 'node-positions')).toBe(source)
  })
  test(`${kind}: actual preview drag and controlled updates defeat stale Apply`, async ({
    page
  }) => {
    await open(page, kind)
    await preview(page)
    const before = await previewNode(page)
    await page.mouse.move(before.x, before.y)
    await page.mouse.down()
    await page.mouse.move(before.x + 30, before.y + 15, { steps: 3 })
    await page.mouse.up()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'stale'
    )
    await expect(
      page.getByRole('button', { name: 'Apply arrangement', exact: true })
    ).toBeDisabled()
    const nodes = JSON.parse((await read(page, 'node-positions'))!) as Array<{
      id: string
      position: { x: number; y: number }
    }>
    const node = nodes.find((n) => n.id === 'cache')!
    const camera = JSON.parse((await read(page, 'camera'))!)
    expect(node.position.x).toBeCloseTo(
      before.node.position.x + 30 / camera.zoom,
      5
    )
    expect(node.position.y).toBeCloseTo(
      before.node.position.y + 15 / camera.zoom,
      5
    )
    await preview(page)
    await page
      .getByRole('button', {
        name: 'Move application-controlled Database',
        exact: true
      })
      .click()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-preview-status',
      'stale'
    )
    await expect(
      page.getByRole('button', { name: 'Apply arrangement', exact: true })
    ).toBeDisabled()
  })
}
