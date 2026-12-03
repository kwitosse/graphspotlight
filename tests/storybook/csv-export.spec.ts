import { expect, test, type Download } from '@playwright/test'

async function readCsv(download: Download) {
  const stream = await download.createReadStream()
  expect(stream).not.toBeNull()
  let text = ''
  for await (const chunk of stream!.setEncoding('utf8')) text += chunk
  return text
}

test('CSV export validates and downloads source and filtered view tables', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=csv-export--export-tables&viewMode=story'
  )
  const scope = page.getByRole('combobox', { name: 'Export scope' })
  const exportButton = page.getByRole('button', {
    name: 'Export and validate both tables'
  })
  const downloadNodes = page.getByRole('link', { name: 'Download nodes.csv' })
  const downloadEdges = page.getByRole('link', { name: 'Download edges.csv' })

  await exportButton.click()
  await expect(downloadNodes).toHaveCount(0)

  async function downloadTables() {
    const [nodes] = await Promise.all([
      page.waitForEvent('download'),
      downloadNodes.click()
    ])
    const [edges] = await Promise.all([
      page.waitForEvent('download'),
      downloadEdges.click()
    ])
    expect(nodes.suggestedFilename()).toBe('nodes.csv')
    expect(edges.suggestedFilename()).toBe('edges.csv')
    return [await readCsv(nodes), await readCsv(edges)]
  }

  const unfilteredTables = [
    'id,label\r\n42,Gateway\r\n001,=Orders\r\n003,Archive\r\n',
    'id,source,target,directed,label\r\nbackup,003,42,false,\r\n__edge:42->001:1,42,001,true,\r\n__edge:42->001:2,42,001,false,\r\n'
  ]

  await scope.selectOption('visible')
  await exportButton.click()
  await expect(page.getByText('Reimported 3 nodes and 3 edges.')).toBeVisible()
  expect(await downloadTables()).toEqual(unfilteredTables)

  await page.getByRole('checkbox', { name: 'Hide Archive' }).check()
  await expect(
    page.getByText('Visible services: Gateway, =Orders')
  ).toBeVisible()
  await scope.selectOption('source')
  await exportButton.click()
  await expect(page.getByText('Reimported 3 nodes and 3 edges.')).toBeVisible()
  expect(await downloadTables()).toEqual(unfilteredTables)

  await scope.selectOption('visible')
  await expect(downloadNodes).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Delimiter' }).selectOption(';')
  await page
    .getByRole('checkbox', {
      name: 'Prefix formula-like cells for spreadsheets'
    })
    .check()
  await exportButton.click()
  await expect(page.getByText('Reimported 2 nodes and 2 edges.')).toBeVisible()
  expect(await downloadTables()).toEqual([
    "id;label\r\n42;Gateway\r\n001;'=Orders\r\n",
    'id;source;target;directed;label\r\n__edge:42->001:1;42;001;true;\r\n__edge:42->001:2;42;001;false;\r\n'
  ])
})
