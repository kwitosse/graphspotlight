import { expect, test } from '@playwright/test'

test('critical-path updates the deadline, slack and both tied paths when an activity changes', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=critical-path--reschedule-activities'
  )
  const total = page.getByRole('status', { name: 'Project duration' })
  const table = page.getByRole('table', { name: 'Activity schedule in hours' })
  const implementation = table.getByRole('row', { name: /^Implementation/ })
  const archive = table.getByRole('row', { name: /^Archive notes/ })
  const links = page
    .getByRole('list', { name: 'Critical dependencies' })
    .getByRole('listitem')
  await expect(total).toHaveText('9 hours')
  await expect(implementation.getByRole('cell')).toHaveText([
    '4',
    '2',
    '6',
    '4',
    '8',
    '2',
    'No'
  ])
  await expect(archive.getByRole('cell')).toHaveText([
    '2',
    '0',
    '2',
    '7',
    '9',
    '7',
    'No'
  ])
  await expect(links).toHaveText([
    'Intake → Security review',
    'Security review → Publish'
  ])

  await page
    .getByRole('checkbox', { name: 'Shorten security review to four hours' })
    .check()
  await expect(total).toHaveText('7 hours')
  await expect(implementation.getByRole('cell')).toHaveText([
    '4',
    '2',
    '6',
    '2',
    '6',
    '0',
    'Yes'
  ])
  await expect(archive.getByRole('cell')).toHaveText([
    '2',
    '0',
    '2',
    '5',
    '7',
    '5',
    'No'
  ])
  await expect(links).toHaveText([
    'Intake → Implementation',
    'Intake → Security review',
    'Implementation → Publish',
    'Security review → Publish'
  ])

  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'analyzeCriticalPath'
  )
})
