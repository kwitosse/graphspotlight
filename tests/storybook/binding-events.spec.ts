import { expect, test } from '@playwright/test'

type Point = { x: number; y: number }
type EventRecord = { kind: string; result: unknown }
type GraphReadout = { points: { id: string; point: Point }[] }

for (const framework of ['React', 'Vue']) {
  test(
    framework.toLowerCase() +
      ' events preserve native payloads and public graph controls',
    async ({ page, context, browserName }) => {
      await page.goto(
        '/storybook/iframe.html?id=binding-events--' +
          framework.toLowerCase() +
          '-events&viewMode=story'
      )
      const report = page.getByRole('status')
      const region = page.getByRole('region', {
        name: framework + ' graph input canvas'
      })
      const canvas = region.locator('canvas').first()
      const action = (name: string) =>
        page.getByRole('button', { name }).click()
      const log = async (): Promise<EventRecord[]> =>
        JSON.parse((await report.textContent()) || '[]')
      const latest = async (kind: string) =>
        (await log()).reverse().find((entry) => entry.kind === kind)?.result
      await expect
        .poll(() => latest('ready'))
        .toMatchObject({ selection: ['store'] })
      if (framework === 'React') {
        expect(await latest('ready')).toMatchObject({
          renderer: 'custom server icon'
        })
        await action('Try duplicate graph input')
        await expect
          .poll(() => latest('graph input error'))
          .toEqual(expect.any(String))
        await expect(canvas).toBeVisible()
        await action('Restore graph input')
        await page
          .getByRole('checkbox', { name: 'Use a renderer factory' })
          .check()
        await expect
          .poll(() => latest('ready'))
          .toMatchObject({ renderer: 'placement' })
        await expect(
          region.getByRole('group', { name: 'React service graph' })
        ).toBeVisible()
      }
      await action('Lay out both services')
      await expect.poll(() => latest('layout applied')).toEqual({ nodes: 2 })
      await action('Zoom the graph to 125%')
      await expect
        .poll(() => latest('inspect viewport'))
        .toMatchObject({ viewport: { zoom: 1.25 } })
      const { points } = (await latest('inspect viewport')) as GraphReadout
      const edge = points.find(({ id }) => id === 'edge')?.point
      const store = points.find(({ id }) => id === 'store')?.point
      if (!edge || !store)
        throw new Error('Both service points must be rendered.')
      const readBounds = async () => {
        await canvas.scrollIntoViewIfNeeded()
        const bounds = await canvas.boundingBox()
        if (!bounds) throw new Error('Service graph canvas is missing.')
        return bounds
      }
      const bounds = await readBounds()
      await canvas.hover({ position: edge })
      await expect
        .poll(() => latest('hover'))
        .toMatchObject({ type: 'node', nodeId: 'edge' })
      await canvas.click({ position: edge })
      await expect
        .poll(() => latest('node'))
        .toMatchObject({
          nodeId: 'edge',
          team: 'Platform',
          nativeType: 'pointerup',
          zoom: 1.25,
          screenPoint: expect.any(Object),
          worldPoint: expect.any(Object)
        })
      if (framework === 'React')
        await expect(
          region.getByRole('group', { name: 'React service graph' })
        ).toBeFocused()
      await canvas.click({
        position: { x: (edge.x + store.x) / 2, y: (edge.y + store.y) / 2 }
      })
      await expect
        .poll(() => latest('edge'))
        .toMatchObject({ edgeId: 'writes', requests: 42 })
      const background = { x: 28, y: bounds.height - 28 }
      await canvas.click({ position: background })
      await expect
        .poll(() => latest('canvas'))
        .toMatchObject({ nativeType: 'pointerup' })
      if (framework === 'React') {
        await canvas.click({ position: edge, button: 'right' })
        await expect
          .poll(() => latest('context menu'))
          .toMatchObject({
            target: 'node:context-menu',
            nativeType: 'contextmenu'
          })
      }

      await action('Select both services')
      await expect
        .poll(() => latest('inspect selection'))
        .toMatchObject({ selection: ['edge', 'store'] })
      const drag = async () => {
        const bounds = await readBounds()
        await page.mouse.move(bounds.x + edge.x, bounds.y + edge.y)
        await page.mouse.down()
        await page.mouse.move(bounds.x + edge.x + 25, bounds.y + edge.y + 25, {
          steps: 4
        })
        await page.mouse.up()
      }
      await drag()
      if (framework === 'React') {
        await expect
          .poll(() => latest('drag group rejected'))
          .toEqual(expect.any(String))
        await action('Clear selection and remembered positions')
        await expect
          .poll(() => latest('inspect clear'))
          .toMatchObject({ selection: [] })
        await drag()
        await expect
          .poll(() => latest('drag lifecycle completed'))
          .toMatchObject({
            nodeId: 'edge',
            team: 'Platform',
            position: expect.any(Object)
          })
      } else {
        await expect
          .poll(() => latest('drag end'))
          .toMatchObject({
            nodeId: 'edge',
            team: 'Platform',
            group: ['edge', 'store'],
            position: expect.any(Object),
            previousPosition: expect.any(Object)
          })
        await expect
          .poll(() => latest('drag lifecycle completed'))
          .toMatchObject({ nodeId: 'edge', team: 'Platform' })
        await action('Clear selection and remembered positions')
        await expect
          .poll(() => latest('inspect clear'))
          .toMatchObject({ selection: [] })
      }

      // Real touches need the Chromium DevTools protocol.
      if (browserName === 'chromium') {
        const touchBounds = await readBounds()
        const cdp = await context.newCDPSession(page)
        try {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [
              {
                id: 1,
                x: touchBounds.x + background.x,
                y: touchBounds.y + background.y
              }
            ]
          })
          await expect
            .poll(() => latest('long press'))
            .toMatchObject({
              nativeType: 'pointerdown',
              screenPoint: expect.any(Object)
            })
        } finally {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchEnd',
            touchPoints: []
          })
          await cdp.detach()
        }
      }
      await canvas.dblclick({ position: background })
      await expect
        .poll(() => latest('double click completed'))
        .toBeGreaterThan(1.25)
      await region.evaluate((element) => {
        element.addEventListener(
          'pointerdown',
          (event) => {
            element.dataset.pointer = String(event.pointerId)
          },
          { capture: true, once: true }
        )
      })
      await canvas.hover({ position: background })
      const panBounds = await readBounds()
      await page.mouse.down({ button: 'middle' })
      try {
        await page.mouse.move(
          panBounds.x + background.x + 20,
          panBounds.y + background.y,
          { steps: 3 }
        )
        await region
          .getByRole('group', { name: framework + ' service graph' })
          .evaluate((element) => {
            const pointer = element.closest('section')?.dataset.pointer
            if (!pointer || !element.hasPointerCapture(Number(pointer)))
              throw new Error(
                'The graph did not capture the middle-button pan.'
              )
            element.releasePointerCapture(Number(pointer))
          })
        await page.mouse.move(
          panBounds.x + background.x + 22,
          panBounds.y + background.y
        )
        await expect
          .poll(() => latest('pan cancelled'))
          .toBe('lost-pointer-capture')
      } finally {
        await page.mouse.up({ button: 'middle' })
      }
      expect(await latest('graph event')).toEqual(expect.any(String))
    }
  )
}

test('Vue reports controlled camera and selection, region gestures, and failure recovery', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=binding-events--vue-events&viewMode=story'
  )
  const report = page.getByRole('status')
  const canvas = page
    .getByRole('region', { name: 'Vue graph input canvas' })
    .locator('canvas')
    .first()
  const act = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  const log = async (): Promise<EventRecord[]> =>
    JSON.parse((await report.textContent()) ?? '[]')
  const latest = async (kind: string) =>
    (await log()).reverse().find((event) => event.kind === kind)?.result
  await expect(canvas).toBeVisible()
  await act('Control Vue selection and camera')
  await expect.poll(() => latest('viewport changed')).toBe(1.1)
  await act('Try duplicate Vue input')
  await expect
    .poll(() => latest('graph input error'))
    .toEqual(expect.any(String))
  await expect(canvas).toBeVisible()
  await act('Restore Vue input')
  await act('Zoom the graph to 125%')
  await expect
    .poll(() => latest('inspect viewport'))
    .toMatchObject({ viewport: { zoom: 1.25 } })
  const { points } = (await latest('inspect viewport')) as GraphReadout
  const start = points.find(({ id }) => id === 'edge')?.point
  const store = points.find(({ id }) => id === 'store')?.point
  if (!start || !store) throw new Error('Expected both service positions')
  await act('Limit Vue group dragging')
  const visibleBounds = await canvas.boundingBox()
  if (!visibleBounds) throw new Error('Expected visible canvas')
  await page.mouse.move(visibleBounds.x + start.x, visibleBounds.y + start.y)
  await page.mouse.down()
  await page.mouse.move(
    visibleBounds.x + start.x + 24,
    visibleBounds.y + start.y + 10,
    { steps: 4 }
  )
  await page.mouse.up()
  await expect
    .poll(() => latest('drag group rejected'))
    .toEqual(expect.any(String))
  await canvas.scrollIntoViewIfNeeded()
  const frame = await canvas.boundingBox()
  if (!frame) throw new Error('Expected visible region surface')
  await page.keyboard.down('Shift')
  await page.mouse.move(frame.x + 25, frame.y + 25)
  await page.mouse.down()
  await page.mouse.move(
    frame.x + (start.x + store.x) / 2,
    frame.y + start.y + 30,
    { steps: 8 }
  )
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect.poll(() => latest('region proposed')).toBe(1)
  await expect.poll(() => latest('selection changed')).toEqual(['edge'])
  await expect.poll(() => latest('selection update')).toEqual(['edge'])
})

test('Vue filters, centers and exports through props and its ref', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=binding-events--vue-events&viewMode=story'
  )
  const canvas = page
    .getByRole('region', { name: 'Vue graph input canvas' })
    .locator('canvas')
    .first()
  const act = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  const latest = async (kind: string) =>
    (
      JSON.parse(
        (await page.getByRole('status').textContent()) ?? '[]'
      ) as EventRecord[]
    )
      .reverse()
      .find((event) => event.kind === kind)?.result
  await expect(canvas).toBeVisible()
  const locate = 'Center on Storage and take a picture'
  await act(locate)
  await expect
    .poll(() => latest('located storage'))
    .toEqual({
      centered: true,
      zoom: 1.5,
      image: 'image/png',
      vector: 'image/svg+xml'
    })
  await canvas.dblclick()
  await expect
    .poll(() => latest('node double click'))
    .toMatchObject({ nodeId: 'store', team: 'Data', nativeType: 'dblclick' })
  await act('Hide or show Storage')
  await act(locate)
  await expect
    .poll(() => latest('located storage'))
    .toMatchObject({ centered: false })
})
