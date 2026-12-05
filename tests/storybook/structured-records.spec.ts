import { expect, test } from '@playwright/test'

test('inspect-inputs converts both record inputs and reports the missing port', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=structured-records--inspect-inputs'
  )
  const input = page.getByRole('combobox', { name: 'Input', exact: true })
  const convert = page.getByRole('button', { name: 'Convert records' })
  const output = page.getByLabel('Converted graph records')
  await convert.click()
  await expect(page.getByText('3 nodes, 2 edges and 2 groups')).toBeVisible()
  await expect(output).toContainText('~record/tree-edge/1/1')
  await expect(output).toContainText('"parentId": "platform"')
  await expect(output).toContainText('"sourcePort": "send"')
  await expect(output).toContainText('"target": "left"')

  await input.selectOption('adjacency')
  await convert.click()
  await expect(page.getByText('3 nodes, 3 edges and 2 groups')).toBeVisible()
  await expect(output).toContainText('~record/adj-edge/2/1')
  await expect(output).toContainText('"directed": false')

  await input.selectOption('missing-port')
  await convert.click()
  await expect(page.getByRole('alert')).toContainText('UNKNOWN_PORT')
  await expect(page.getByRole('alert')).toContainText(
    'rows[1].neighbors[1].targetPort'
  )
  await expect(output).toHaveCount(0)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'recordsFromTree'
  )
})
