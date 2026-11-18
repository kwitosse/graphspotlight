import { test, expect } from '@playwright/test'
for (const flavor of ['vanilla', 'react']) {
  test(`${flavor}: keyboard preview, typed conditions, recipe restore, empty/error and stale recovery`, async ({
    page
  }) => {
    await page.goto(`/examples/${flavor}/saved-queries/`)
    const builder = page.getByRole('region', {
      name: 'Saved graph query builder'
    })
    // Native keyboard controls use the shared Vanilla controller in both hosts.
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .focus()
    await page.keyboard.press('Enter')
    const status = builder.locator('[data-status]')
    await expect(status).toContainText('explained matches')
    await expect(builder.locator('[data-matches]')).toContainText(
      'Exact edges:'
    )
    await builder
      .getByRole('button', { name: 'Save recipe', exact: true })
      .click()
    const original = await builder
      .getByLabel('Local query recipe JSON')
      .inputValue()
    expect(JSON.parse(original)).toMatchObject({ version: 1, scope: 'visible' })
    await builder
      .getByRole('button', { name: 'Save view and query', exact: true })
      .click()
    await expect(status).toContainText('saved locally')
    // Restore directly while preview highlights are still active.
    await builder
      .getByRole('button', { name: 'Restore view and query', exact: true })
      .click()
    await expect(status).toContainText('restored')
    await builder.getByLabel('Scope', { exact: true }).selectOption('source')
    await builder
      .getByRole('button', { name: 'Restore view and query', exact: true })
      .click()
    await expect(status).toContainText('restored')
    await expect(builder.getByLabel('Scope', { exact: true })).toHaveValue(
      'visible'
    )
    await builder.getByLabel('Local query recipe JSON').fill('{broken')
    await builder
      .getByRole('button', { name: 'Restore recipe', exact: true })
      .click()
    await expect(status).toContainText('Error:')
    await builder.getByLabel('Local query recipe JSON').fill(original)
    await builder
      .getByRole('button', { name: 'Restore recipe', exact: true })
      .click()
    await expect(status).toContainText('validated')
    await builder.getByLabel('Attribute', { exact: true }).fill('team')
    await builder.getByLabel('JSON scalar value').fill('"No such team"')
    await builder
      .getByRole('button', { name: 'Add condition', exact: true })
      .focus()
    await page.keyboard.press('Enter')
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('No matches')
    await builder.getByRole('button', { name: 'Reset', exact: true }).click()
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('explained matches')
    await page
      .getByRole('button', { name: 'Toggle Commerce visibility' })
      .click()
    await expect(status).toContainText('view changed')
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('explained matches')
    await page.getByRole('button', { name: 'Change source risk' }).click()
    await expect(status).toContainText('source changed')
    await page.getByRole('button', { name: 'Toggle invalid view' }).click()
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('View unavailable')
    await page.getByRole('button', { name: 'Toggle invalid view' }).click()
    await builder.getByRole('button', { name: 'Reset', exact: true }).click()
    // Queue and cancel in one event turn before the scheduled computation.
    await builder.evaluate((element) => {
      element.querySelector<HTMLButtonElement>('[data-preview]')!.click()
      element.querySelector<HTMLButtonElement>('[data-cancel]')!.click()
    })
    await expect(status).toContainText('Cancelled')
    await expect(builder.locator('[data-matches] li')).toHaveCount(0)
  })
}
