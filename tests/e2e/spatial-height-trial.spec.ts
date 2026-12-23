import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const route = '/vanilla/spatial/index.html?fixture=height'

async function readRecord(page: Page) {
  const link = page.getByRole('link', { name: 'Save trial record' })
  await expect(link).toBeFocused()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    link.press('Enter')
  ])
  expect(download.suggestedFilename()).toMatch(
    /^surveyed-heights-[AB]-(elevation|spatial)\.json$/
  )
  return JSON.parse(await readFile((await download.path())!, 'utf8'))
}

async function submitCaseBAnswers(page: Page) {
  await page.getByLabel('Height difference (m)').fill('6')
  const system = page.getByLabel('System ID')
  await system.fill('SYS-732')
  await system.press('Enter')
  return readRecord(page)
}

for (const fixture of ['A', 'B']) {
  const higher = fixture === 'A' ? ['Cedar', 'SYS-209'] : ['Flint', 'SYS-732']
  const lower = fixture === 'A' ? ['Aster', 'SYS-417'] : ['Dune', 'SYS-356']
  const unknown = fixture === 'A' ? ['Beacon', 'SYS-583'] : ['Elm', 'SYS-891']
  for (const view of ['elevation', 'spatial']) {
    test(`scores case ${fixture} in the assigned ${view} view`, async ({
      page
    }) => {
      await page.goto(`${route}&trial=${view}&case=${fixture}`)
      const start = page.getByRole('button', { name: 'Start trial' })
      await expect(start).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(start).toBeFocused()
      await expect(page.getByRole('list', { name: 'Devices' })).toHaveCount(0)
      await start.press('Enter')
      await expect(page.getByRole('radio', { name: '3D view' })).toHaveCount(0)
      const list = page.getByRole('list', { name: 'Devices' })
      await list.getByRole('button', { name: unknown[0] }).press('Enter')
      await expect(page.locator('#details')).toContainText(unknown[1]!)
      await expect(page.locator('#details')).toContainText('Not placed')
      const elevation = page.getByRole('region', { name: 'Side elevation' })
      if (view === 'elevation') {
        await expect(elevation.getByRole('button')).toHaveCount(2)
        await elevation.getByRole('button', { name: lower[0] }).press('Enter')
        await elevation.getByRole('button', { name: higher[0] }).press('Enter')
      } else {
        await expect(elevation).toHaveCount(0)
        await page.getByRole('button', { name: 'Top', exact: true }).click()
        await list.getByRole('button', { name: higher[0] }).click()
        const host = page.locator('#spatial')
        const canvas = host.locator('canvas')
        await canvas.scrollIntoViewIfNeeded()
        // The view pauses while it is off screen and draws one frame later.
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve))
            )
        )
        const snapshot = JSON.parse(
          (await host.getAttribute('data-spatial-state'))!
        )
        expect((snapshot.camera.pitch * 180) / Math.PI).toBeCloseTo(89)
        const box = (await canvas.boundingBox())!
        await canvas.press('Escape')
        // The lower device is drawn about 10 px further down. Click between both.
        const pick = () =>
          page.mouse.click(
            box.x + snapshot.selectedScreen.x,
            box.y + snapshot.selectedScreen.y + 5
          )
        await pick()
        const first = await list.locator('[aria-pressed="true"]').textContent()
        await pick()
        const selected = list.locator('[aria-pressed="true"]')
        await expect
          .poll(async () => [first, await selected.textContent()].sort())
          .toEqual([lower[0], higher[0]].sort())
        const second = await selected.textContent()
        if (second !== higher[0]) await pick()
      }
      await page.getByLabel('Height difference (m)').fill('6')
      await page.getByLabel('System ID').fill(higher[1]!)
      await page
        .getByRole('button', { name: 'Submit current selection and answers' })
        .press('Enter')
      const record = await readRecord(page)
      expect(record).toMatchObject({
        view,
        fixture,
        success: true,
        submitted: true,
        selected: higher[1],
        correct: { selection: true, system: true, difference: true },
        nonTargetPicks: 2
      })
      expect(record.elapsedMs).toBeGreaterThan(0)
      expect(record.picks[0]).toEqual({ id: unknown[1], origin: 'list' })
      expect(
        record.picks.some((p: { origin: string }) => p.origin === view)
      ).toBe(true)
      await expect(
        page.getByRole('button', {
          name: 'Submit current selection and answers'
        })
      ).toHaveCount(0)
    })
  }
}

test('records failed and abandoned attempts separately on fresh trials', async ({
  page
}) => {
  for (const submitted of [true, false]) {
    await page.goto(`${route}&trial=elevation&case=B`)
    await page.getByRole('button', { name: 'Start trial' }).click()
    if (submitted) {
      await page
        .getByRole('region', { name: 'Side elevation' })
        .getByRole('button', { name: 'Dune' })
        .click()
      await page.getByLabel('Height difference (m)').fill('5')
      await page.getByLabel('System ID').fill('SYS-356')
    }
    await page
      .getByRole('button', {
        name: submitted
          ? 'Submit current selection and answers'
          : 'End without answering'
      })
      .click()
    expect(await readRecord(page)).toMatchObject({
      submitted,
      success: false,
      selected: submitted ? 'SYS-356' : null,
      correct: { selection: false, system: false, difference: false },
      nonTargetPicks: submitted ? 1 : 0
    })
  }
})

for (const input of ['', '   ']) {
  const name = input === '' ? 'empty' : 'whitespace-only'
  test(`Enter with ${name} search keeps a fresh trial unselected`, async ({
    page
  }) => {
    // Case B puts the correct target first in source order.
    await page.goto(`${route}&trial=elevation&case=B`)
    await page.getByRole('button', { name: 'Start trial' }).press('Enter')
    const search = page.getByRole('searchbox', { name: 'Find device' })
    await search.fill(input)
    await search.press('Enter')

    expect(await submitCaseBAnswers(page)).toMatchObject({
      submitted: true,
      selected: null,
      success: false,
      correct: { selection: false, difference: true, system: true },
      picks: [],
      nonTargetPicks: 0
    })
  })
}

test('Enter with no match or an empty search preserves a wrong selection', async ({
  page
}) => {
  await page.goto(`${route}&trial=elevation&case=B`)
  await page.getByRole('button', { name: 'Start trial' }).press('Enter')
  const list = page.getByRole('list', { name: 'Devices' })
  await list.getByRole('button', { name: 'Dune', exact: true }).press('Enter')
  const search = page.getByRole('searchbox', { name: 'Find device' })
  await search.fill('unmatched')
  await search.press('Enter')
  await expect(page.locator('#status')).toContainText('No device matches')
  await search.fill('')
  await search.press('Enter')

  expect(await submitCaseBAnswers(page)).toMatchObject({
    submitted: true,
    selected: 'SYS-356',
    success: false,
    correct: { selection: false, difference: true, system: true },
    picks: [{ id: 'SYS-356', origin: 'list' }],
    nonTargetPicks: 1
  })
})

test('Enter with a matching search records the deliberate target selection', async ({
  page
}) => {
  await page.goto(`${route}&trial=elevation&case=B`)
  await page.getByRole('button', { name: 'Start trial' }).press('Enter')
  const search = page.getByRole('searchbox', { name: 'Find device' })
  await search.fill('  fLiNt  ')
  await search.press('Enter')

  expect(await submitCaseBAnswers(page)).toMatchObject({
    submitted: true,
    selected: 'SYS-732',
    success: true,
    correct: { selection: true, difference: true, system: true },
    picks: [{ id: 'SYS-732', origin: 'search' }],
    nonTargetPicks: 0
  })
})
