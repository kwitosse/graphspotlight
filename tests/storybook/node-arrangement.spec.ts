import { expect, test } from '@playwright/test'

test('node arrangement uses native keys, preserves world coordinates and rejects a stale edit', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=node-arrangement--arrange-selected-nodes&viewMode=story'
  )
  const report = page.getByRole('status', { name: 'Arrangement result' })
  const readout = page.getByLabel('World positions')
  const state = async () => JSON.parse((await readout.textContent()) ?? '{}')
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await expect(report).toHaveText('Select nodes and choose an arrangement.')
  const initial = await state()
  await button('Align top').focus()
  await page.keyboard.press('Enter')
  await expect(report).toHaveText('Moved 2 nodes.')
  await expect(button('Align top')).toBeFocused()
  const aligned = await state()
  expect(aligned).toMatchObject({
    guide: { kind: 'align', axis: 'y', coordinate: -67 },
    nodes: [
      { id: 'ingress', position: { x: -150, y: -50 } },
      { id: 'api', position: { x: -70, y: -52 } },
      { id: 'cache', position: { x: 60, y: -50 } },
      { id: 'store', position: { x: 170, y: -49 } }
    ],
    undoCount: 1
  })
  const canvas = page
    .getByRole('region', { name: 'Arrangement canvas' })
    .locator('canvas')
    .first()
  const guidePainted = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { width, height } = element
      const pixels = element
        .getContext('2d')!
        .getImageData(0, 0, width, height).data
      return pixels.some(
        (red, index) =>
          index % 4 === 0 &&
          red === 194 &&
          pixels[index + 1] === 83 &&
          pixels[index + 2] === 22
      )
    })
  await expect.poll(guidePainted).toBe(true)

  await button('Change zoom').press('Space')
  await expect(report).toHaveText('Zoom is 115%.')
  expect((await state()).nodes).toEqual(aligned.nodes)
  expect((await state()).guide).toEqual(aligned.guide)
  await expect.poll(guidePainted).toBe(true)

  await page.keyboard.press('ControlOrMeta+z')
  await expect(report).toHaveText('Align nodes')
  expect((await state()).nodes).toEqual(initial.nodes)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(async () => (await state()).nodes).toEqual(aligned.nodes)

  await button('Distribute horizontally').press('Enter')
  await expect(report).toHaveText('Moved 1 node.')
  expect(await state()).toMatchObject({
    guide: { kind: 'distribute', axis: 'x', gap: 50 },
    nodes: [
      aligned.nodes[0],
      { id: 'api', position: { x: -50, y: -52 } },
      aligned.nodes[2],
      aligned.nodes[3]
    ]
  })

  await page.getByRole('checkbox', { name: 'Ingress (anchor)' }).press('Space')
  await button('Align left').press('Enter')
  await expect(report).toHaveText('The alignment anchor must be selected.')
  await page.getByRole('checkbox', { name: 'Ingress (anchor)' }).press('Space')
  await button('Simulate a concurrent move').press('Enter')
  await expect(report).toHaveText(
    'The source graph, measured geometry or node pins changed after planning.'
  )
  expect((await state()).nodes[1].position).toEqual({ x: -50, y: -46 })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(report).toHaveText('Node api changed after this step.')
  expect((await state()).nodes[1].position).toEqual({ x: -50, y: -46 })
})
