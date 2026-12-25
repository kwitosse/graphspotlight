import { expect, test } from '@playwright/test'

test('mermaid-and-graphviz opens both formats and names what differs', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=diagram-import--mermaid-and-graphviz&viewMode=story'
  )
  const text = page.getByRole('textbox', { name: 'Diagram text' })
  const notes = page.getByRole('list', { name: 'Notes' })
  const graph = (nodes: number) =>
    page.locator(`[aria-label="Diagram with ${nodes} nodes"]`)
  await expect(graph(5)).toBeVisible()
  await expect(notes).toContainText('line 3: The shape "cyl" is drawn as pill.')

  await expect(page.getByText('Shop: 3 nodes · Warehouse')).toBeVisible()

  await text.fill('flowchart LR\n  a --> b\n  b ->')
  await expect(graph(2)).toBeVisible()
  await expect(notes).toContainText('Mistake, line 3')

  await page.getByRole('button', { name: 'Graphviz' }).click()
  await expect(graph(3)).toBeVisible()
  await expect(notes).toBeEmpty()
  await expect(page.getByText('Nightly backup · Office: 2')).toBeVisible()
  await text.fill('digraph { a -> b')
  await expect(notes).toContainText('This bracket is not closed.')
  await expect(graph(3)).toBeVisible()
})
