import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

type Positions = Array<{
  id: string
  position: { x: number; y: number } | null
}>
const positions = async (page: Page): Promise<Positions> =>
  JSON.parse(
    (await page.locator('#graph').getAttribute('data-node-positions'))!
  )
const fields = async (
  page: Page
): Promise<Array<{ id: string; [key: string]: unknown }>> =>
  JSON.parse((await page.locator('#graph').getAttribute('data-node-fields'))!)
const camera = async (page: Page) =>
  JSON.parse((await page.locator('#graph').getAttribute('data-camera'))!) as {
    width: number
    height: number
    zoom: number
    center: { x: number; y: number }
  }
const initialPage = readFileSync(
  new URL('../../examples/shared/layout-update-page-1.json', import.meta.url),
  'utf8'
)
test.afterEach(async ({ page }, info) => {
  if (!page.isClosed() && (await page.locator('#graph').count())) {
    await info.attach('public-workflow-final.json', {
      body: JSON.stringify({
        positions: await positions(page),
        nodeFields: await fields(page),
        camera: await camera(page),
        policy: await page.locator('#graph').getAttribute('data-policy'),
        placement: await page.locator('#graph').getAttribute('data-placement'),
        jobs: await page.locator('#graph').getAttribute('data-jobs'),
        status: await page.locator('#status').textContent()
      }),
      contentType: 'application/json'
    })
    if (await page.locator('#graph canvas').count())
      await info.attach('actual-canvas.png', {
        body: await page.locator('#graph canvas').screenshot(),
        contentType: 'image/png'
      })
  }
})
async function ready(page: Page, kind: 'vanilla' | 'react') {
  await page.goto(`/${kind}/layout-updates/`)
  await expect(page.locator('#graph')).toHaveAttribute('data-placement', 'idle')
  await expect(
    page.getByRole('searchbox', { name: 'Search graph items' })
  ).toHaveCount(1)
  await expect
    .poll(() =>
      page.locator('#graph canvas').evaluate((canvas) => {
        const c = canvas as HTMLCanvasElement
        const pixels = c
          .getContext('2d')!
          .getImageData(0, 0, c.width, c.height).data
        let different = 0
        for (let i = 0; i < pixels.length; i += 64)
          if (
            pixels[i] !== pixels[0] ||
            pixels[i + 1] !== pixels[1] ||
            pixels[i + 2] !== pixels[2]
          )
            different++
        return different
      })
    )
    .toBeGreaterThan(10)
}
async function nextFrames(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
}
async function holdFirstPage(page: Page) {
  let seen = false,
    release!: () => void,
    done!: () => void
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  const finished = new Promise<void>((resolve) => {
    done = resolve
  })
  await page.route('**/*layout-update-page-1*.json', async (route) => {
    seen = true
    await blocked
    try {
      await route.fulfill({
        contentType: 'application/json',
        body: initialPage
      })
    } catch {
      /* An actual fetch AbortSignal may retire the routed request first. */
    } finally {
      done()
    }
  })
  return { wait: () => expect.poll(() => seen).toBe(true), release, finished }
}

for (const kind of ['vanilla', 'react'] as const) {
  test(`${kind}: the starting node labels stay inside the canvas on resize`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await ready(page, kind)
    const canvas = page.locator('#graph canvas')
    for (const width of [1440, 320, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      await expect
        .poll(() =>
          canvas.evaluate((element: HTMLCanvasElement) => {
            const { width: w, height: h } = element
            const surface = element.closest<HTMLElement>('#graph')!
            if (Math.abs(w - surface.clientWidth) > 2) return false
            const pixels = element
              .getContext('2d')!
              .getImageData(0, 0, w, h).data
            let left = 0
            let right = 0
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4
                if (
                  pixels[i]! >= 100 ||
                  pixels[i + 1]! >= 100 ||
                  pixels[i + 2]! >= 100
                )
                  continue
                if (x < 6 || x >= w - 6) return false
                if (x < w / 2) left++
                else right++
              }
            }
            return left > 40 && right > 40
          })
        )
        .toBe(true)
    }
  })

  test(`${kind}: explicit loader placement preserves held positions, user camera and full source text`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await ready(page, kind)
    const graph = page.locator('#graph')
    expect(await graph.getAttribute('data-policy')).toBe('manual')
    const beforeFields = await fields(page)
    const before = await positions(page),
      beforeCamera = await camera(page)
    const pixels = await graph
      .locator('canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL())
    await page.getByRole('checkbox', { name: /^Select node Gateway/ }).check()
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await expect(graph).toHaveAttribute('data-placement', 'applied')
    await expect(graph).toHaveAttribute('data-jobs', '1')
    const after = await positions(page)
    const afterFields = await fields(page)
    for (const node of beforeFields)
      expect(afterFields.find((current) => current.id === node.id)).toEqual(
        node
      )
    for (const node of before)
      expect(after.find((current) => current.id === node.id)?.position).toEqual(
        node.position
      )
    for (const id of ['cache', 'worker'])
      expect(
        Number.isFinite(after.find((node) => node.id === id)?.position?.x)
      ).toBe(true)
    expect(await camera(page)).toEqual(beforeCamera)
    await expect
      .poll(() =>
        graph
          .locator('canvas')
          .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL())
      )
      .not.toBe(pixels)
    const search = page.getByRole('searchbox', { name: 'Search graph items' })
    await search.fill('非同期')
    await expect(
      page.getByRole('button', {
        name: 'Focus node Background worker / 非同期処理',
        exact: true
      })
    ).toBeVisible()
    await search.press('ArrowDown')
    expect(await camera(page)).toEqual(beforeCamera)
    await search.fill('')
    await page
      .getByRole('combobox', { name: 'Update policy' })
      .selectOption('new-nodes')
    await graph.scrollIntoViewIfNeeded()
    const box = (await graph.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -90)
    await expect.poll(() => camera(page)).not.toEqual(beforeCamera)
    const panned = await camera(page)
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await expect.poll(async () => (await positions(page)).length).toBe(6)
    await expect(graph).toHaveAttribute('data-placement', 'applied')
    await expect(graph).toHaveAttribute('data-jobs', '2')
    const afterSecondFields = await fields(page)
    for (const node of afterFields)
      expect(
        afterSecondFields.find((current) => current.id === node.id)
      ).toEqual(node)
    expect(await camera(page)).toEqual(panned)
    expect(
      (await positions(page)).find((node) => node.id === 'monitor')?.position
    ).toEqual({ x: 1000, y: 700 })
    await expect(page.locator('#status')).toContainText(
      '1 offered positions kept'
    )
    await page
      .getByRole('button', { name: 'Focus new nodes explicitly' })
      .click()
    await expect.poll(() => camera(page)).not.toEqual(panned)
    const focusedCamera = await camera(page)
    await test.info().attach('public-workflow-transitions.json', {
      body: JSON.stringify({
        before,
        beforeFields,
        beforeCamera,
        after,
        afterFields,
        afterSecondFields,
        cameraAfterUserZoom: panned,
        afterSecondPage: await positions(page),
        focusedCamera
      }),
      contentType: 'application/json'
    })
    await page
      .getByRole('combobox', { name: 'Update policy' })
      .selectOption('local')
    await page
      .getByRole('button', { name: 'Place unpositioned nodes explicitly' })
      .click()
    await expect(graph).toHaveAttribute('data-placement', 'applied')
    await expect(graph).toHaveAttribute('data-jobs', '3')
    await expect(page.locator('#evidence')).toContainText('"cache"')
    expect(await camera(page)).toEqual(focusedCamera)
    await page
      .getByRole('button', { name: 'Arrange all unpinned manually' })
      .click()
    await expect(page.locator('#status')).toContainText(
      'Explicit manual layout complete'
    )
    await expect(graph).toHaveAttribute('data-jobs', '4')
    expect(await camera(page)).toEqual(focusedCamera)
    for (const node of before)
      expect(
        (await positions(page)).find((current) => current.id === node.id)
          ?.position
      ).toEqual(node.position)
    expect(
      (await positions(page)).find((node) => node.id === 'monitor')?.position
    ).toEqual({ x: 1000, y: 700 })
    expect(
      (await positions(page)).find((node) => node.id === 'gateway')?.position
    ).toEqual(before.find((node) => node.id === 'gateway')?.position)
    expect(errors).toEqual([])
  })
}

test('real shared pointer drag wins before a delayed neighbor response and is preserved by placement', async ({
  page
}) => {
  await ready(page, 'vanilla')
  const held = await holdFirstPage(page)
  try {
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await held.wait()
    const graph = page.locator('#graph'),
      view = await camera(page),
      before = await positions(page)
    const source = before.find((node) => node.id === 'gateway')!.position!
    await graph.scrollIntoViewIfNeeded()
    const box = (await graph.boundingBox())!
    const x = box.x + view.width / 2 + (source.x - view.center.x) * view.zoom
    const y = box.y + view.height / 2 + (source.y - view.center.y) * view.zoom
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 80, y + 45, { steps: 4 })
    await page.mouse.up()
    await expect
      .poll(
        async () =>
          (await positions(page)).find((node) => node.id === 'gateway')
            ?.position
      )
      .not.toEqual(source)
    const dragged = (await positions(page)).find(
      (node) => node.id === 'gateway'
    )!.position
    held.release()
    await held.finished
    await expect(graph).toHaveAttribute('data-placement', 'applied')
    expect(
      (await positions(page)).find((node) => node.id === 'gateway')?.position
    ).toEqual(dragged)
    expect(
      (await positions(page)).find((node) => node.id === 'database')?.position
    ).toEqual(before.find((node) => node.id === 'database')?.position)
  } finally {
    held.release()
  }
})

test('cancelled real fetch cannot publish a late page or placement', async ({
  page
}) => {
  await ready(page, 'vanilla')
  const before = await positions(page),
    view = await camera(page)
  const held = await holdFirstPage(page)
  try {
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await held.wait()
    await page
      .getByRole('button', { name: 'Cancel load and placement' })
      .click()
    await expect(page.locator('#status')).toContainText('cancelled')
    held.release()
    await held.finished
    await nextFrames(page)
    expect(await positions(page)).toEqual(before)
    expect(await camera(page)).toEqual(view)
    await expect(page.locator('#graph')).toHaveAttribute('data-jobs', '0')
  } finally {
    held.release()
  }
})

test('source deletion invalidates a delayed request without recreating its anchor', async ({
  page
}) => {
  await ready(page, 'vanilla')
  const held = await holdFirstPage(page)
  try {
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await held.wait()
    await page
      .getByRole('button', { name: 'Delete Gateway', exact: true })
      .click()
    held.release()
    await held.finished
    await nextFrames(page)
    expect((await positions(page)).map((node) => node.id)).toEqual(['database'])
    await expect(page.locator('#graph')).toHaveAttribute('data-jobs', '0')
    await expect(
      page.getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    ).toBeDisabled()
  } finally {
    held.release()
  }
})

test('hidden additions remain full-text source results without a false visible placement', async ({
  page
}) => {
  await ready(page, 'vanilla')
  await page
    .getByRole('button', { name: 'Hide additions', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-placement',
    'no-op'
  )
  await expect(page.locator('#status')).toContainText('2 hidden')
  const result = page.getByRole('button', {
    name: 'Focus node Cache service — full source name remains available',
    exact: true
  })
  await expect(result).toBeDisabled()
  await expect(result.locator('..')).toContainText('Hidden by the current view')
  expect(
    (await positions(page)).find((node) => node.id === 'cache')?.position
  ).toBeNull()
})

test('thin React teardown/remount has one presenter and an old fetch cannot affect its successor', async ({
  page
}) => {
  await ready(page, 'react')
  const held = await holdFirstPage(page)
  try {
    await page
      .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
      .click()
    await held.wait()
    await page
      .getByRole('button', { name: 'Unmount demo', exact: true })
      .click()
    await expect(page.locator('#graph canvas')).toHaveCount(0)
    await page
      .getByRole('button', { name: 'Remount demo', exact: true })
      .click()
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-placement',
      'idle'
    )
    held.release()
    await held.finished
    await nextFrames(page)
    expect((await positions(page)).map((node) => node.id)).toEqual([
      'gateway',
      'database'
    ])
    await expect(page.locator('#graph')).toHaveAttribute('data-jobs', '0')
    await expect(
      page.getByRole('searchbox', { name: 'Search graph items' })
    ).toHaveCount(1)
  } finally {
    held.release()
  }
})
