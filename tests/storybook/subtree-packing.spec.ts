import { expect, test } from '@playwright/test'

test('compares compact packing with the default on measured HTML cards', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=visuals-demos--vanilla-subtree-packing&viewMode=story'
  )
  const example = page.frameLocator('iframe.catalog-frame')
  const graph = example.locator('#graph')
  const cards = graph.locator('[data-graphora-html-node]')
  const selector = example.getByLabel('Tree packing')
  await expect(graph).toHaveAttribute('data-packing', 'interval')
  await expect(selector).toHaveValue('interval')
  await expect(graph.locator('canvas').first()).toBeVisible()
  await expect(cards).toHaveCount(11)
  await expect(example.locator('#interval-area')).toHaveText('467,810')
  await expect(example.locator('#compact-area')).toHaveText('375,560')

  await selector.selectOption('compact')
  await expect(graph).toHaveAttribute('data-packing', 'compact')
  await expect(
    example.locator('[data-packing="compact"][aria-current="true"]')
  ).toHaveCount(1)
  await expect(graph.getByText('Search index')).toBeVisible()
  await expect(graph.getByText('Delivery tracker')).toBeVisible()
  const cardBoxes = await cards.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      return { left, right, top, bottom }
    })
  )
  for (const [index, a] of cardBoxes.entries())
    for (const b of cardBoxes.slice(index + 1))
      expect(
        a.right < b.left ||
          b.right < a.left ||
          a.bottom < b.top ||
          b.bottom < a.top
      ).toBe(true)

  await selector.selectOption('interval')
  await expect(graph).toHaveAttribute('data-packing', 'interval')
  await expect(page.getByRole('link', { name: 'Read source' })).toHaveAttribute(
    'href',
    '../source/examples/vanilla/subtree-packing/src/recipe.ts.html'
  )
})
