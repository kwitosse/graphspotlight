import { test, expect } from '@playwright/test'
for (const flavor of ['vanilla', 'react']) {
  test(`${flavor}: keyboard preview, typed conditions, recipe restore, empty/error and stale recovery`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${flavor}/saved-queries/`)
    const builder = page.getByRole('region', {
      name: 'Saved graph query builder'
    })
    // Native keyboard controls use the shared Vanilla controller in both hosts.
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .focus()
    await page.keyboard.press('Enter')
    const status = builder.locator('[data-query-status]')
    await expect(status).toContainText('explained matches')
    await expect(builder.locator('[data-matches]')).toContainText(
      'Exact edges:'
    )
    await builder
      .getByRole('button', { name: 'Save query', exact: true })
      .click()
    const original = await builder.getByLabel('Saved query (JSON)').inputValue()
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
    await builder
      .getByRole('combobox', { name: 'Scope', exact: true })
      .selectOption('source')
    await builder
      .getByRole('button', { name: 'Restore view and query', exact: true })
      .click()
    await expect(status).toContainText('restored')
    await expect(
      builder.getByRole('combobox', { name: 'Scope', exact: true })
    ).toHaveValue('visible')
    await builder.getByLabel('Saved query (JSON)').fill('{broken')
    await builder
      .getByRole('button', { name: 'Restore query', exact: true })
      .click()
    await expect(status).toContainText('Error:')
    await builder.getByLabel('Saved query (JSON)').fill(original)
    await builder
      .getByRole('button', { name: 'Restore query', exact: true })
      .click()
    await expect(status).toContainText('validated')
    await builder.getByLabel('Attribute', { exact: true }).fill('team')
    await builder.getByLabel('Value (JSON)').fill('"No such team"')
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
    await page.getByRole('button', { name: 'Show or hide Commerce' }).click()
    await expect(status).toContainText('view changed')
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('explained matches')
    await page.getByRole('button', { name: 'Change a risk value' }).click()
    await expect(status).toContainText('source changed')
    await page.getByRole('button', { name: 'Try an invalid view' }).click()
    await builder
      .getByRole('button', { name: 'Preview query', exact: true })
      .click()
    await expect(status).toContainText('View unavailable')
    await page.getByRole('button', { name: 'Try an invalid view' }).click()
    await builder.getByRole('button', { name: 'Reset', exact: true }).click()
    // Queue and cancel in one event turn before the scheduled computation.
    await builder.evaluate((element) => {
      element.querySelector<HTMLButtonElement>('[data-preview]')!.click()
      element.querySelector<HTMLButtonElement>('[data-cancel]')!.click()
    })
    await expect(status).toContainText('Cancelled')
    await expect(builder.locator('[data-matches] li')).toHaveCount(0)
    // Full 64-node AST, maximally escaped strings, same combined browser path.
    const leaf = {
      kind: 'attribute',
      field: '\0'.repeat(128),
      op: 'eq',
      value: '\0'.repeat(256)
    }
    const maximal = {
      version: 1,
      scope: 'source',
      hops: null,
      where: {
        kind: 'and',
        conditions: [
          ...Array.from({ length: 3 }, () => ({
            kind: 'or',
            conditions: Array.from({ length: 16 }, () => leaf)
          })),
          ...Array.from({ length: 12 }, () => leaf)
        ]
      }
    }
    await builder.getByLabel('Saved query (JSON)').fill(JSON.stringify(maximal))
    await builder
      .getByRole('button', { name: 'Restore query', exact: true })
      .click()
    await expect(status).toContainText('validated')
    await builder
      .getByRole('button', { name: 'Save view and query', exact: true })
      .click()
    const envelope = JSON.parse(
      await builder.getByLabel('Saved view and query (JSON)').inputValue()
    )
    expect(envelope.query).toEqual(maximal)
    expect(envelope.view.presentation.config).toEqual({ version: 1 })
    await builder.getByRole('button', { name: 'Reset', exact: true }).click()
    await builder
      .getByRole('button', { name: 'Restore view and query', exact: true })
      .click()
    await expect(status).toContainText('restored')
    expect(
      JSON.parse(
        (await builder.locator('[data-conditions]').textContent()) ?? ''
      )
    ).toEqual(maximal.where)
    // Execute each host's actual pagehide cleanup, including React unmount.
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent('pagehide', { persisted: false })
      )
    )
    await expect(page.locator('#app')).toBeEmpty()
    await page.evaluate(() => window.dispatchEvent(new Event('resize')))
    expect(errors).toEqual([])
  })
}

for (const [flavor, width] of [
  ['vanilla', 1280],
  ['react', 390]
] as const) {
  for (const variant of ['query', 'view and query'] as const) {
    test(`${flavor}: rejected ${variant} restore preserves the active preview`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`/${flavor}/saved-queries/`)
      const builder = page.getByRole('region', {
        name: 'Saved graph query builder'
      })
      const scope = builder.getByRole('combobox', {
        name: 'Scope',
        exact: true
      })
      const conditions = builder.locator('[data-conditions]')
      const status = builder.locator('[data-query-status]')
      const results = builder.locator('[data-matches] li')
      const canvas = page.locator('[data-graph] canvas')
      const readFrame = () =>
        canvas.evaluate(async (element: HTMLCanvasElement) => {
          await new Promise(requestAnimationFrame)
          return element.toDataURL()
        })
      const unhighlightedFrame = await readFrame()

      await builder
        .getByRole('button', { name: 'Preview query', exact: true })
        .press('Enter')
      await expect(status).toContainText('explained matches')
      const currentConditions = await conditions.textContent()
      const currentResults = await results.allTextContents()
      expect(currentResults.length).toBeGreaterThan(0)
      await expect
        .poll(async () => (await readFrame()) !== unhighlightedFrame)
        .toBe(true)
      // The highlight fades in, so wait for two equal pictures.
      let highlightedFrame = ''
      await expect(async () => {
        const last = highlightedFrame
        highlightedFrame = await readFrame()
        expect(highlightedFrame === last).toBe(true)
      }).toPass({ intervals: [200] })

      await builder
        .getByRole('button', { name: `Save ${variant}`, exact: true })
        .press('Enter')
      const restore = builder.getByRole('button', {
        name: `Restore ${variant}`,
        exact: true
      })
      const input = builder.getByLabel(
        variant === 'query'
          ? 'Saved query (JSON)'
          : 'Saved view and query (JSON)'
      )
      const valid = await input.inputValue()
      const invalid = JSON.parse(valid)
      if (variant === 'query') {
        invalid.scope = 'source'
        invalid.version = 2
      } else {
        invalid.query.scope = 'source'
        invalid.view.layoutId = 'missing-layout'
      }
      for (const [candidate, diagnostic] of [
        ['{broken', /^Error:/],
        [
          JSON.stringify(invalid),
          variant === 'query'
            ? /Invalid v1 graph query descriptor/
            : /unknown layoutId/
        ]
      ] as const) {
        await input.fill(candidate)
        await restore.press('Enter')
        await expect(status).toContainText(diagnostic)
        expect(await results.allTextContents()).toEqual(currentResults)
        await expect(scope).toHaveValue('visible')
        expect(await conditions.textContent()).toBe(currentConditions)
        await expect(input).toHaveValue(candidate)
        await expect(restore).toBeFocused()
        expect(await readFrame()).toBe(highlightedFrame)
      }

      await input.fill(valid)
      await restore.press('Enter')
      await expect(status).toContainText('Preview to')
      await expect(results).toHaveCount(0)
      await builder
        .getByRole('button', { name: 'Preview query', exact: true })
        .press('Enter')
      await expect(results).toHaveText(currentResults)
    })
  }
}
