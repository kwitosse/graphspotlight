import { expect, test } from '@playwright/test'

test('engine journal surfaces an unavailable view and recovers the last usable configuration', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=engine-journal--inspect-lifecycle&viewMode=story'
  )
  await page
    .getByRole('button', { name: 'Recover a stale source view' })
    .click()
  const status = page.getByRole('status')
  await expect(status).toContainText('stale view recovered')
  const data = JSON.parse((await status.textContent()) || '{}')
  expect(data.result).toEqual({
    errorName: 'GraphViewUnavailableError',
    retainedSource: 1,
    current: true,
    retained: {
      attempted: 2,
      failure: 'The source revision needs review.',
      status: 'stale',
      version: 1
    },
    state: 'current'
  })
  expect(data.lifecycle).toContainEqual(
    expect.objectContaining({
      event: 'view:error',
      error: 'The source revision needs review.'
    })
  )
})
