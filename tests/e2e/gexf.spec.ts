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
    actual.replace('mode="static"', 'mode="dynamic"'),
    actual.replace('version="1.3"', 'version="2.0"'),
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
        if (data[i] === 52 && data[i + 1] === 85 && data[i + 2] === 239)
          painted++
      return painted
    })
  expect(pixels).toBeGreaterThan(100)
  expect(errors).toEqual([])
})

test('restores and imports the original GEXF sample without reloading', async ({
  page
}) => {
  await page.goto('/vanilla/gexf/')
  const status = page.locator('#status')
  const graph = page.locator('#graph')
  const source = page.getByRole('textbox', { name: 'GEXF source' })
  const restore = page.getByRole('button', { name: 'Restore sample' })
  const snapshot = async () =>
    JSON.parse((await graph.getAttribute('data-snapshot'))!) as {
      version: number
      nodes: { id: string }[]
    }

  await expect(status).toHaveAttribute('data-state', 'ready')
  const originalXml = await source.inputValue()
  const original = await snapshot()

  await page.getByRole('button', { name: 'Try a file with groups' }).click()
  await expect(source).toHaveValue(/<nodes\/>/)
  await expect(status).toHaveAttribute('data-state', 'error')
  await page.keyboard.press('Tab')
  await expect(restore).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(source).toHaveValue(originalXml)
  await expect(status).toHaveAttribute('data-state', 'ready')
  const recovered = await snapshot()
  expect(recovered.version).toBeGreaterThan(original.version)
  expect(recovered.nodes.map(({ id }) => id)).toEqual(['001', 'api', 'queue'])

  await source.fill(
    '<gexf xmlns="http://gexf.net/1.3" version="1.3"><graph mode="static" defaultedgetype="directed"><nodes><node id="custom"/></nodes><edges/></graph></gexf>'
  )
  await page.getByRole('button', { name: 'Validate and import' }).click()
  await expect(status).toHaveAttribute('data-state', 'ready')
  const edited = await snapshot()
  expect(edited.nodes.map(({ id }) => id)).toEqual(['custom'])

  await restore.click()
  await expect(source).toHaveValue(originalXml)
  await expect(status).toHaveAttribute('data-state', 'ready')
  const restored = await snapshot()
  expect(restored.version).toBeGreaterThan(edited.version)
  expect(restored.nodes.map(({ id }) => id)).toEqual(['001', 'api', 'queue'])
})
