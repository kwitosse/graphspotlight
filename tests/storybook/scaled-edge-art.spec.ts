import { expect, test } from '@playwright/test'

test('scaled edge art switches paint with hysteresis and exports at fixed scale', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=scaled-edge-art--capture-custom-stroke&viewMode=story'
  )
  const report = page.getByRole('status')
  const act = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await expect(report).toContainText('"action": "detail"')
  expect(await data()).toMatchObject({
    edgeDetail: 'all',
    reducedPaints: 0,
    pickedEdge: 'ship'
  })
  expect((await data()).fullPaints).toBeGreaterThan(0)
  await act('Zoom out')
  expect(await data()).toMatchObject({ edgeDetail: 'important', fullPaints: 0 })
  expect((await data()).reducedPaints).toBeGreaterThan(0)
  await act('Return just above threshold')
  expect(await data()).toMatchObject({ edgeDetail: 'important', zoom: 0.95 })
  await act('Restore edge detail')
  expect(await data()).toMatchObject({ edgeDetail: 'all', zoom: 1.15 })
  await act('Change the accent')
  await act('Export SVG and PNG at 1.6×')
  const colored = await data()
  expect(colored).toMatchObject({
    accent: '#c25a36',
    details: {
      activeStatus: 'ready',
      svgStroke: true,
      svgScale: 1.6,
      svgPrimitives: {
        rectRadius: '4',
        circleRadius: '4',
        ellipseYRadius: '3',
        lineEnd: '8',
        polygonPoints: '3,-6 11,0 3,6',
        polylinePoints: '18,-6 26,0 18,6',
        pathGeometry: expect.stringMatching(/^M/),
        textDirection: 'rtl',
        embeddedImage: true,
        imageWidth: '18'
      }
    }
  })
  expect(colored.details.pngWidth).toBeGreaterThan(250)
  await act('Toggle the offline paint')
  await act('Export SVG and PNG at 1.6×')
  expect(await data()).toMatchObject({
    details: {
      activeStatus: 'fallback',
      svgStroke: true,
      svgScale: 1.6,
      pngFallback: 'The example is using its offline paint.'
    }
  })
})
