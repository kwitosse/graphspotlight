import { expect, test, type Page } from '@playwright/test'

const startButton = (page: Page) =>
  page.getByRole('button', { name: 'Start from Source output' })
const targetSelect = (page: Page) => page.getByLabel('Destination port')
const connection = (page: Page) => page.getByLabel('Current connection')
const status = (page: Page) => page.locator('#connection-status')

async function startFromSource(page: Page) {
  await startButton(page).focus()
  await page.keyboard.press('Enter')
  await expect(targetSelect(page)).toBeFocused()
}

async function confirm(page: Page) {
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('button', { name: 'Confirm connection' })
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Approve edit' })).toBeFocused()
}

test('keyboard creates and reconnects the same edge as one undo step per approval', async ({
  page
}) => {
  await page.goto('/?demo=keyboard')
  await startFromSource(page)
  await page.keyboard.press('t')
  await expect(targetSelect(page)).toHaveValue('0')
  await confirm(page)
  await expect(connection(page)).toHaveAttribute('data-batches', '0')
  await page.keyboard.press('Enter')
  await expect(connection(page)).toHaveText(
    'connection: source.out → target.in'
  )
  await expect(connection(page)).toHaveAttribute('data-batches', '1')
  await expect(startButton(page)).toBeFocused()

  await page.keyboard.press('Tab')
  const reconnect = page.getByRole('button', { name: 'Move connection target' })
  await expect(reconnect).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(targetSelect(page)).toBeFocused()
  await page.keyboard.press('b')
  await expect(targetSelect(page)).toHaveValue('1')
  await confirm(page)
  await page.keyboard.press('Enter')
  await expect(connection(page)).toHaveText(
    'connection: source.out → backup.in'
  )
  await expect(connection(page)).toHaveAttribute('data-batches', '2')
  await expect(reconnect).toBeFocused()

  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  const redo = page.getByRole('button', { name: 'Redo', exact: true })
  await undo.press('Enter')
  await expect(connection(page)).toHaveText(
    'connection: source.out → target.in'
  )
  await undo.press('Enter')
  await expect(connection(page)).toHaveText('None')
  await redo.press('Enter')
  await expect(connection(page)).toHaveText(
    'connection: source.out → target.in'
  )
  await redo.press('Enter')
  await expect(connection(page)).toHaveText(
    'connection: source.out → backup.in'
  )
  await expect(connection(page)).toHaveAttribute('data-batches', '6')
})

test('native controls explain invalid targets, denial, Escape and stale approval', async ({
  page
}) => {
  await page.goto('/?demo=keyboard')
  await startFromSource(page)
  const confirmButton = page.getByRole('button', { name: 'Confirm connection' })
  await targetSelect(page).selectOption({ label: 'Backup output' })
  await expect(status(page)).toContainText('only accepts outgoing')
  await expect(confirmButton).toBeDisabled()
  await targetSelect(page).selectOption({ label: 'Occupied input' })
  await expect(status(page)).toContainText('at most 1')
  await expect(confirmButton).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(status(page)).toHaveText('Connection cancelled.')
  await expect(startButton(page)).toBeFocused()

  await startFromSource(page)
  await page.keyboard.press('t')
  await confirm(page)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Decline edit' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status(page)).toHaveText('Connection declined.')
  await expect(startButton(page)).toBeFocused()

  await startFromSource(page)
  await page.keyboard.press('t')
  await confirm(page)
  await page.keyboard.press('Escape')
  await expect(status(page)).toHaveText('Connection cancelled.')
  await expect(startButton(page)).toBeFocused()

  await startFromSource(page)
  await page.keyboard.press('t')
  await confirm(page)
  await page.getByRole('button', { name: 'Refresh graph data' }).press('Enter')
  await expect(status(page)).toHaveText('The graph changed during the edit.')
  await expect(startButton(page)).toBeFocused()
  await expect(connection(page)).toHaveText('None')
  await expect(connection(page)).toHaveAttribute('data-batches', '0')
})
