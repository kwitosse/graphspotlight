import { expect, test } from '@playwright/test'

test('controlled clicks replace, add and toggle exactly once while moved gestures do not select', async ({
  page
}) => {
  await page.goto('/react/callbacks/')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  await expect(host).toHaveAttribute('data-positions', /.+/)
  const points = JSON.parse((await host.getAttribute('data-positions'))!) as {
    id: string
    screen: { x: number; y: number }
  }[]
  const rect = (await surface.boundingBox())!
  const position = (id: string) => {
    const { x, y } = points.find((node) => node.id === id)!.screen
    return { x: rect.x + x, y: rect.y + y }
  }
  const plan = position('plan')
  const build = position('build')
  const link = { x: (plan.x + build.x) / 2, y: (plan.y + build.y) / 2 }
  const verify = position('verify')
  const click = ({ x, y }: { x: number; y: number }) => page.mouse.click(x, y)
  const selection = (nodes: string[], edges: string[], count: number) =>
    Promise.all([
      expect(host).toHaveAttribute(
        'data-selection',
        JSON.stringify({ selectedNodeIds: nodes, selectedEdgeIds: edges })
      ),
      expect(host).toHaveAttribute('data-selection-proposals', String(count))
    ])

  await click(plan)
  await page.keyboard.down('Meta')
  await click(verify)
  await page.keyboard.up('Meta')
  await selection(['verify'], [], 2)
  await page.getByLabel('Control or Command click').selectOption('add')
  await click(plan)
  const addModifier = (await page.evaluate(() =>
    navigator.platform.startsWith('Mac')
  ))
    ? 'Meta'
    : 'Control'
  await page.keyboard.down(addModifier)
  await click(verify)
  await click(link)
  await page.keyboard.up(addModifier)
  await selection(['plan', 'verify'], ['plan-build'], 5)

  await page.getByLabel('Control or Command click').selectOption('toggle')
  await page.keyboard.down('Meta')
  await click(plan)
  await click(link)
  await selection(['verify'], [], 7)
  const before = await host.getAttribute('data-source-version')
  await page.mouse.move(verify.x, verify.y)
  await page.mouse.down()
  await page.mouse.move(verify.x + 20, verify.y + 24)
  await page.mouse.up()
  await page.keyboard.up('Meta')
  await selection(['verify'], [], 7)
  await expect(host).toHaveAttribute('data-source-version', before!)
})
