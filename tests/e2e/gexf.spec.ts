import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test('GEXF service multigraph roundtrips downloaded XML and rejects unsupported contexts atomically', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/gexf/')
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready')
  const before = JSON.parse(
    (await page.locator('#graph').getAttribute('data-snapshot'))!
  )
  expect(before.nodes.map((n: { id: string }) => n.id)).toEqual([
    '001',
    'api',
    'queue'
  ])
  expect(before.edges.map((e: { id: string }) => e.id)).toEqual([
    '001',
    'parallel',
    'self',
    'peer'
  ])
  expect(before.edges.map((e: { directed: boolean }) => e.directed)).toEqual([
    true,
    true,
    true,
    false
  ])
  expect(before.nodes[0].data.capacity).toBe('9223372036854775807')
  await page.locator('#export').click()
  await expect(page.locator('#exported')).toHaveAttribute(
    'data-source-unchanged',
    'true'
  )
  await expect(page.locator('#exported')).toHaveAttribute(
    'data-camera-unchanged',
    'true'
  )
  const downloadEvent = page.waitForEvent('download')
  await page.locator('#download').click()
  const download = await downloadEvent
  const actual = await readFile((await download.path())!, 'utf8')
  expect(actual).toContain('9223372036854775807')
  expect(actual).toContain('type="undirected"')
  expect(actual).toContain('kind="http"')
  expect(actual).toContain('kind="queue"')
  expect(actual).toContain('weight="0.5"')
  expect(actual).not.toContain('position')
  await page.locator('#xml').fill(actual)
  await page.locator('#import').click()
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready')
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await page.locator('#graph').getAttribute('data-snapshot'))!
        ).version
    )
    .toBeGreaterThan(before.version)
  const accepted = await page.locator('#graph').getAttribute('data-snapshot'),
    viewport = await page.locator('#graph').getAttribute('data-viewport'),
    canvas = await page
      .locator('#graph canvas')
      .evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await page.locator('#invalid').click()
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'error')
  expect(await page.locator('#graph').getAttribute('data-snapshot')).toBe(
    accepted
  )
  expect(
    await page
      .locator('#graph canvas')
      .evaluate((element: HTMLCanvasElement) => element.toDataURL())
  ).toBe(canvas)
  await expect(page.locator('#evidence')).toContainText('GEXF_UNSUPPORTED')
  for (const invalid of [
    actual.replace('<gexf ', '<gexf xmlns:y="urn:proprietary" '),
    actual.replace('mode="static"', 'mode="dynamic"'),
    actual.replace('<gexf ', '<gexf xmlns:viz="http://gexf.net/1.3/viz" '),
    '<!DOCTYPE gexf SYSTEM "https://example.invalid/external.dtd">' +
      actual.replace(/<\?xml.*?\?>/, '')
  ]) {
    await page.locator('#xml').fill(invalid)
    await page.locator('#import').click()
    await expect(page.locator('#status')).toHaveAttribute('data-state', 'error')
    expect(await page.locator('#graph').getAttribute('data-snapshot')).toBe(
      accepted
    )
    expect(await page.locator('#graph').getAttribute('data-viewport')).toBe(
      viewport
    )
    expect(
      await page
        .locator('#graph canvas')
        .evaluate((element: HTMLCanvasElement) => element.toDataURL())
    ).toBe(canvas)
  }
  const pixels = await page
    .locator('#graph canvas')
    .evaluate((element: HTMLCanvasElement) => {
      const data = element
        .getContext('2d')!
        .getImageData(0, 0, element.width, element.height).data
      let painted = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 15 && data[i + 1] === 118 && data[i + 2] === 110)
          painted++
      return painted
    })
  expect(pixels).toBeGreaterThan(100)
  expect(errors).toEqual([])
})
