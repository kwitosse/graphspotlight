import { expect, test, type Page } from '@playwright/test'
import type {
  LayoutGeometrySnapshot,
  LocalInsertionReport
} from '@graphspotlight/layouts'
type SourceNode = {
  id: string
  key: string
  position: { x: number; y: number } | null
  [key: string]: unknown
}
const data = async <T>(page: Page, key: string): Promise<T> =>
  JSON.parse((await page.locator('#graph').getAttribute(`data-${key}`))!)
test.afterEach(async ({ page, browser }, info) => {
  if (page.isClosed() || !(await page.locator('#graph').count())) return
  const state = await page
    .locator('#graph')
    .evaluate((element) => ({ ...(element as HTMLElement).dataset }))
  const fixture = page.locator('[data-insertion-fixture-status]')
  await info.attach('final-public-state.json', {
    body: JSON.stringify({
      browser: browser.version(),
      state,
      status: await page.locator('#status').textContent(),
      fixture: (await fixture.count()) ? await fixture.textContent() : null
    }),
    contentType: 'application/json'
  })
  if (await page.locator('#graph canvas').count()) {
    const png = await page
      .locator('#graph canvas')
      .evaluate(
        (element) => (element as HTMLCanvasElement).toDataURL().split(',')[1]
      )
    await info.attach('canonical-canvas.png', {
      body: Buffer.from(png, 'base64'),
      contentType: 'image/png'
    })
  }
})
function verify(
  nodes: SourceNode[],
  geometry: LayoutGeometrySnapshot,
  affected: Set<string>
) {
  const boxes = nodes.map((node) => {
    const body = geometry.nodes.find((body) => body.key === node.key)!
    expect(node.position).not.toBeNull()
    return {
      key: node.key,
      left: node.position!.x - body.size.width / 2 - body.padding.left,
      right: node.position!.x + body.size.width / 2 + body.padding.right,
      top: node.position!.y - body.size.height / 2 - body.padding.top,
      bottom: node.position!.y + body.size.height / 2 + body.padding.bottom
    }
  })
  for (let a = 0; a < boxes.length; a++)
    for (let b = a + 1; b < boxes.length; b++) {
      const x = boxes[a],
        y = boxes[b]
      if (!affected.has(x.key) && !affected.has(y.key)) continue
      expect(
        x.left < y.right &&
          x.right > y.left &&
          x.top < y.bottom &&
          x.bottom > y.top
      ).toBe(false)
    }
  return boxes
}
for (const kind of ['vanilla', 'react'] as const)
  for (const scenario of ['free', 'local', 'blocked'] as const) {
    test(`${kind}: measured insertion ${scenario} preserves authority, exact padding and camera`, async ({
      page,
      browser
    }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(`/${kind}/layout-updates/`)
      await page
        .getByText('Measured local insertion scenarios', { exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Prepare measured fixture', exact: true })
        .click()
      await expect(
        page.locator('[data-insertion-fixture-status]')
      ).toContainText('Three existing cards measured')
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      const before = await data<SourceNode[]>(page, 'node-fields'),
        camera = await data(page, 'camera'),
        canvas = page.locator('#graph canvas'),
        originalPixels = await canvas.evaluate((element) =>
          (element as HTMLCanvasElement).toDataURL()
        )
      expect(before).toHaveLength(3)
      const action = {
        free: 'Insert measured cards in free space',
        local: 'Create space with explicit local release',
        blocked: 'Diagnose blocked pinned insertion'
      }[scenario]
      await page.getByRole('button', { name: action, exact: true }).click()
      await expect(page.locator('#graph')).toHaveAttribute(
        'data-placement',
        scenario === 'blocked' ? 'conflict' : 'applied'
      )
      await expect(
        page.locator('[data-insertion-fixture-status]')
      ).toContainText(
        scenario === 'blocked'
          ? 'No verified position patch'
          : 'Affected rectangles verified'
      )
      const after = await data<SourceNode[]>(page, 'node-fields'),
        afterCamera = await data(page, 'camera'),
        geometry = await data<LayoutGeometrySnapshot>(page, 'layout-geometry'),
        report = await data<LocalInsertionReport>(page, 'insertion')
      expect(afterCamera).toEqual(camera)
      expect(
        geometry.nodes.every(
          (node) =>
            JSON.stringify(node.padding) ===
            JSON.stringify({ top: 8, right: 20, bottom: 12, left: 4 })
        )
      ).toBe(true)
      for (const old of before) {
        const current = after.find((node) => node.id === old.id)!
        if (scenario === 'local' && old.id === 'space') {
          expect({ ...current, position: null }).toEqual({
            ...old,
            position: null
          })
          expect(current.position).not.toEqual(old.position)
          expect(
            Math.hypot(
              current.position!.x - old.position!.x,
              current.position!.y - old.position!.y
            )
          ).toBeLessThanOrEqual(160)
        } else expect(current).toEqual(old)
      }
      const added =
        scenario === 'free'
          ? ['insert-wide', 'insert-island']
          : ['insert-offered']
      expect(after).toHaveLength(scenario === 'free' ? 5 : 4)
      expect(
        await page.locator('#graph').getAttribute('data-position-commits')
      ).toBe(scenario === 'blocked' ? '0' : '1')
      if (scenario === 'blocked') {
        expect(report.status).toBe('conflict')
        expect(report.affectedVerification).toBe('unknown')
        expect(
          after.find((node) => node.id === 'insert-offered')?.position
        ).toEqual({ x: 0, y: 0 })
        await expect(
          page.locator('[data-insertion-fixture-status]')
        ).toContainText('Source additions remain present')
      } else {
        expect(report.status).toBe(
          scenario === 'free' ? 'inserted' : 'space-created'
        )
        expect(report.affectedVerification).toBe('complete')
        expect(report.affectedOverlaps).toBe(0)
        const boxes = verify(
          after,
          geometry,
          new Set([...added, ...report.movedOldKeys])
        )
        if (scenario === 'local') {
          const released = boxes.find((node) => node.key === 'space')!
          expect(released.left).toBeGreaterThanOrEqual(-220)
          expect(released.right).toBeLessThanOrEqual(220)
          expect(released.top).toBeGreaterThanOrEqual(-180)
          expect(released.bottom).toBeLessThanOrEqual(180)
          expect(report.movedOldKeys).toEqual(['space'])
          expect(
            after.find((node) => node.id === 'insert-offered')?.position
          ).toEqual({ x: 0, y: 0 })
        } else {
          expect(
            report.components.map((component) => component.nodeCount)
          ).toEqual([1, 1])
          expect(report.movedOldKeys).toEqual([])
          const search = page.getByRole('searchbox', {
            name: 'Search graph items'
          })
          await search.fill('isolated tall')
          const fullResult = page.getByRole('button', {
            name: 'Focus node New isolated tall card',
            exact: true
          })
          await fullResult.focus()
          await fullResult.press('Enter')
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => resolve())
                )
              )
          )
          expect(await data(page, 'camera')).toEqual(camera)
        }
      }
      await expect
        .poll(() =>
          canvas.evaluate((element) =>
            (element as HTMLCanvasElement).toDataURL()
          )
        )
        .not.toBe(originalPixels)
      const domCards = await page
          .locator('[data-graphora-html-node]')
          .evaluateAll((elements) =>
            elements.map((element) => ({
              id: element.getAttribute('data-graphora-html-node'),
              width: (element as HTMLElement).offsetWidth,
              height: (element as HTMLElement).offsetHeight
            }))
          ),
        measurements = await data<
          Array<{ id: string; width: number; height: number }>
        >(page, 'measurements')
      expect(domCards).toHaveLength(after.length)
      for (const card of domCards) {
        expect(measurements.find((item) => item.id === card.id)).toEqual(card)
        expect(
          geometry.nodes.find((node) => String(node.id) === card.id)?.size
        ).toEqual({ width: card.width, height: card.height })
      }
      expect(
        new Set(measurements.map((item) => `${item.width}/${item.height}`)).size
      ).toBeGreaterThan(1)
      expect(errors).toEqual([])
      await test.info().attach('insertion-public-state.json', {
        body: JSON.stringify({
          browser: browser.version(),
          kind,
          scenario,
          before,
          after,
          camera,
          afterCamera,
          geometry,
          report,
          measurements,
          domCards
        }),
        contentType: 'application/json'
      })
      await test.info().attach('html-card-scene.png', {
        body: await page.locator('#graph').screenshot(),
        contentType: 'image/png'
      })
    })
  }
