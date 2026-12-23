import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard'

async function evidence(graph: Locator) {
  return JSON.parse((await graph.getAttribute('data-layout-state'))!) as {
    status: string
    camera: unknown
    positions: unknown[]
    shown: unknown[]
  }
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })

test('explains why Apply, Discard, Load, Reset and Preview are unavailable', async ({
  page
}) => {
  await page.goto('/vanilla/layout-lab/index.html')
  const apply = button(page, 'Apply')
  const discard = button(page, 'Discard')
  const load = button(page, 'Load neighbors')
  await expect(apply).toBeDisabled()
  await expect(apply).toHaveAccessibleDescription(
    'Apply: Run Compare and preview first.'
  )
  await expect(page.locator('#apply-help')).toBeVisible()
  await expect(discard).toHaveAccessibleDescription(
    'Discard: Nothing to discard. Compare and preview first.'
  )
  await expect(load).toBeEnabled()
  await expect(page.locator('#load-help')).toBeHidden()
  await expect(load).not.toHaveAttribute('aria-describedby')

  await load.click()
  await expect(page.locator('#status')).toContainText('Three neighbors')
  await expect(load).toBeDisabled()
  await expect(load).toHaveAccessibleDescription(
    'Load neighbors: Neighbors are already loaded. Reset example to load them again.'
  )

  await button(page, 'Compare and preview').click()
  await expect(page.locator('#status')).toContainText('Previewing')
  await expect(apply).toBeEnabled()
  await expect(page.locator('#apply-help')).toBeHidden()
  await apply.click()
  await expect(page.locator('#status')).toContainText('Arrangement applied')
  await expect(apply).toHaveAccessibleDescription(/already applied/)
  await expect(discard).toHaveAccessibleDescription(
    /Reset example restores the initial positions/
  )

  await button(page, 'Reset example').click()
  await expect(load).toBeEnabled()
  await expect(page.locator('#load-help')).toBeHidden()
})

test('Discard cancels a running comparison without touching positions or camera', async ({
  page
}) => {
  await page.goto('/vanilla/layout-lab/index.html')
  const graph = page.locator('#graph')
  await button(page, 'Load neighbors').click()
  await expect(page.locator('#status')).toContainText('Three neighbors')
  const before = await evidence(graph)

  // Start and cancel in the same task so the comparison is still computing.
  const during = await page.evaluate(() => {
    const byId = (id: string) =>
      document.getElementById(id) as HTMLButtonElement
    byId('preview').click()
    const state = {
      status: JSON.parse(document.getElementById('graph')!.dataset.layoutState!)
        .status as string,
      discardEnabled: !byId('discard').disabled,
      previewReason: document.getElementById('preview-help')!.textContent
    }
    byId('discard').click()
    return state
  })
  expect(during).toEqual({
    status: 'computing',
    discardEnabled: true,
    previewReason:
      'Compare and preview: A comparison is running. Discard cancels it.'
  })
  await expect(page.locator('#status')).toHaveText(
    'Preview discarded. Committed positions and camera retained.'
  )
  // A cancelled run never resurfaces as a preview.
  await page.waitForTimeout(400)
  await expect(page.locator('#status')).toHaveText(
    'Preview discarded. Committed positions and camera retained.'
  )
  expect(await evidence(graph)).toEqual(before)
  await expect(
    page.getByRole('list', { name: 'Layout comparison' })
  ).toBeEmpty()
  await expect(button(page, 'Apply')).toHaveAccessibleDescription(
    'Apply: Run Compare and preview first.'
  )
})

test('goal profiles set the controls by keyboard and apply without motion under reduced motion', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/vanilla/layout-lab/index.html')
  const graph = page.locator('#graph')
  const profile = page.locator('#profile')
  await expect(profile).toHaveValue('custom')
  const initial = await evidence(graph)

  await profile.focus()
  await profile.selectOption('stable')
  await expect(page.getByLabel('Preview mode')).toHaveValue('new')
  await expect(page.getByLabel('Hold anchor in place')).toBeChecked()
  await expect(page.locator('#profile-requires')).toContainText(
    'Existing nodes have positions'
  )
  await expect(page.locator('#status')).toContainText(
    'Stable exploration settings selected'
  )
  // Selecting a profile never moves anything.
  expect((await evidence(graph)).positions).toEqual(initial.positions)

  await button(page, 'Load neighbors').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('Three neighbors')
  await button(page, 'Compare and preview').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText(
    'Previewing New nodes only'
  )
  await button(page, 'Apply').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('Arrangement applied')
  const applied = await evidence(graph)
  expect(
    applied.positions.every((node) => (node as { position: unknown }).position)
  ).toBe(true)
  await page.waitForTimeout(300)
  expect((await evidence(graph)).positions).toEqual(applied.positions)

  // A manual change leaves the profile.
  await page.getByLabel('Link distance').selectOption('105')
  await expect(profile).toHaveValue('custom')

  await profile.selectOption('groups')
  await expect(page.locator('#profile-unsupported')).toContainText(
    'no group membership'
  )
  await expect(
    page.getByRole('link', { name: 'Open the local groups example' })
  ).toBeVisible()
  await expect(page.getByLabel('Link distance')).toHaveValue('105')
  await expect(page.locator('#status')).toContainText(
    'not available for this fixture'
  )
})

for (const scenario of ['missing', 'rejecting', 'available'] as const) {
  test(`copy recipe handles a ${scenario} clipboard API`, async ({
    page,
    context,
    browserName
  }) => {
    if (scenario === 'missing')
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'clipboard', {
          configurable: true,
          get: () => undefined
        })
      })
    if (scenario === 'rejecting')
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'clipboard', {
          configurable: true,
          get: () => ({
            writeText: () => Promise.reject(new Error('denied'))
          })
        })
      })
    if (scenario === 'available') {
      await context.grantPermissions(clipboardPermissions(browserName))
      await recordClipboardWrites(context)
    }
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/vanilla/layout-lab/index.html')
    await page.getByText('Code for these settings', { exact: true }).click()
    await button(page, 'Copy recipe').click()
    const status = page.locator('#source-status')
    if (scenario === 'available') {
      await expect(status).toHaveText('Recipe copied.')
      expect(await readClipboard(page, browserName)).toContain('Layout Lab')
    } else {
      await expect(status).toContainText('Copy is unavailable here.')
      await expect(status).toContainText('The source text is selected')
      expect(
        await page.evaluate(() => window.getSelection()?.toString() ?? '')
      ).toContain("from '@graphspotlight/engine'")
    }
    expect(errors).toEqual([])
  })
}

test('Select source text selects the full recipe for manual copying', async ({
  page
}) => {
  await page.goto('/vanilla/layout-lab/index.html')
  await page.getByText('Code for these settings', { exact: true }).click()
  await button(page, 'Select source text').click()
  await expect(page.locator('#source-status')).toHaveText(
    'Source text selected. Press Ctrl+C or ⌘C to copy it.'
  )
  const selected = await page.evaluate(
    () => window.getSelection()?.toString() ?? ''
  )
  expect(selected.trim()).toBe(
    (await page.locator('#source-content').textContent())!.trim()
  )
})

test('layout geometry explains actions that wait for the initial layout', async ({
  page,
  request
}) => {
  const html = await (await request.get('/vanilla/layout-geometry/')).text()
  expect(html).toContain('id="ready-help"')
  await page.goto('/vanilla/layout-geometry/')
  await expect(page.locator('#layout-status')).toHaveAttribute(
    'data-ready',
    'true'
  )
  for (const name of [
    'Crowd nodes',
    'Remove overlaps',
    'Overlap separate groups',
    'Route edges'
  ]) {
    await expect(button(page, name)).toBeEnabled()
    await expect(button(page, name)).not.toHaveAttribute('aria-describedby')
  }
  await expect(page.locator('#ready-help')).toBeHidden()
  await expect(
    button(page, 'Pack separate groups')
  ).toHaveAccessibleDescription(
    'Pack separate groups becomes available after Overlap separate groups.'
  )
})

test('network topology explains when PNG export is unavailable', async ({
  page
}) => {
  await page.goto('/vanilla/network-topology/')
  const exportButton = button(page, 'Export PNG')
  await expect(page.locator('#asset-status')).toHaveAttribute(
    'data-state',
    'ready'
  )
  await expect(exportButton).toBeEnabled()
  await expect(page.locator('#export-help')).toBeHidden()
  await expect(exportButton).not.toHaveAttribute('aria-describedby')

  const failing = await page.context().newPage()
  try {
    await failing.route('**/icons/switch.svg', (route) =>
      route.fulfill({ status: 404, body: '' })
    )
    await failing.goto('/vanilla/network-topology/')
    await expect(failing.locator('#asset-status')).toHaveAttribute(
      'data-state',
      'error'
    )
    const blocked = button(failing, 'Export PNG')
    await expect(blocked).toBeDisabled()
    await expect(blocked).toHaveAccessibleDescription(
      'Export PNG is unavailable because an SVG icon failed to load. Reload the example to retry.'
    )
    await expect(failing.locator('#export-help')).toBeVisible()
  } finally {
    await failing.close()
  }
})

test('integration inspector explains the download prerequisite', async ({
  page
}) => {
  await page.goto('/vanilla/integration-inspector/index.html')
  const download = button(page, 'Download previewed JSON')
  await expect(download).toBeDisabled()
  await expect(download).toHaveAccessibleDescription(
    'Download previewed JSON becomes available after Preview local JSON.'
  )
  await button(page, 'Preview local JSON').click()
  await expect(download).toBeEnabled()
  await expect(page.locator('#download-help')).toBeHidden()
  await expect(download).not.toHaveAttribute('aria-describedby')
})
