import { expect, test } from '@playwright/test'

test('Neo4j results grow by clicks and name missing nodes', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    '/storybook/iframe.html?id=neo4j--expand-on-click&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Research database' })
  const status = page.getByRole('status')
  const click = (name: string) =>
    graph.getByRole('button', { name, exact: true }).press('Enter')

  await click('Cooler streets')
  await expect(status).toContainText('since 2011. 4 nodes.')
  await page
    .getByRole('checkbox', { name: 'Return only relationships' })
    .check()
  await click('Noor Castellanos')
  await expect(status).toContainText('5 nodes. Node 4:demo:4 is not in')
  await page
    .getByRole('checkbox', { name: 'Return only relationships' })
    .uncheck()
  await click('Not loaded')
  await expect(status).toContainText('7 nodes.')
  await expect(
    graph.getByRole('button', { name: 'Roofs that breathe', exact: true })
  ).toHaveCount(1)
  expect(errors).toEqual([])
})
