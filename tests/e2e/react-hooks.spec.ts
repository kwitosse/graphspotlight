import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('React selectors skip unrelated records and StrictMode owns one active extension', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/react/callbacks/')
  const panel = page.locator('#source-subscription')
  await expect(panel).toHaveAttribute('data-count', '4')
  const state = async () =>
    JSON.parse(
      (await page
        .locator('#react-extension-status')
        .getAttribute('data-state'))!
    ) as {
      factories: number
      active: number
      setups: number
      disposals: number
      graphEvents: number
    }
  // The extension reports its first state after the graph is mounted.
  await expect(page.locator('#react-extension-status')).toHaveAttribute(
    'data-state',
    /active/
  )
  await expect.poll(async () => (await state()).active).toBe(1)
  const initial = await state()
  expect(initial.factories).toBeGreaterThanOrEqual(1)
  expect(initial.disposals).toBe(initial.factories - 1)
  const renders = await panel.getAttribute('data-renders')
  await page
    .getByRole('button', { name: 'Update source record', exact: true })
    .click()
  await expect
    .poll(async () => (await state()).graphEvents)
    .toBeGreaterThan(initial.graphEvents)
  await expect(panel).toHaveAttribute('data-renders', renders!)
  await page
    .getByRole('button', { name: 'Add source service', exact: true })
    .click()
  await expect(panel).toHaveAttribute('data-count', '5')
  const add = page.getByRole('button', {
    name: 'Add source service',
    exact: true
  })
  await expect(add).toBeDisabled()
  await expect(page.locator('#source-add-help')).toBeVisible()
  await expect(add).toHaveAccessibleDescription(
    'Add source service is unavailable: this fixture already has its extra service.'
  )
  expect(Number(await panel.getAttribute('data-renders'))).toBeGreaterThan(
    Number(renders)
  )
  const factories = (await state()).factories
  await page
    .getByRole('checkbox', { name: 'Extension enabled', exact: true })
    .uncheck()
  await expect.poll(async () => (await state()).active).toBe(0)
  await page
    .getByRole('checkbox', { name: 'Extension enabled', exact: true })
    .check()
  await expect.poll(async () => (await state()).active).toBe(1)
  expect((await state()).factories).toBe(factories)
  await page
    .getByRole('button', { name: 'Hide source panel', exact: true })
    .click()
  await expect(panel).toHaveCount(0)
  await expect.poll(async () => (await state()).active).toBe(0)
  await expect(page.locator('.graph-surface canvas')).toBeVisible()
  await page
    .getByRole('button', { name: 'Show source panel', exact: true })
    .click()
  await expect(panel).toHaveAttribute('data-count', '5')
  await expect(add).toBeDisabled()
  await expect(add).toHaveAccessibleDescription(
    'Add source service is unavailable: this fixture already has its extra service.'
  )
  await expect.poll(async () => (await state()).active).toBe(1)
  expect((await state()).factories).toBeGreaterThan(factories)
  expect(errors).toEqual([])
})

test('development StrictMode replays extension setup with one active owner', async ({
  page
}) => {
  test.skip(
    Boolean(process.env.GRAPHORA_BASE_URL),
    'Development-mode replay is checked against local built packages; public verification exercises the production bundle.'
  )
  const server = await createServer({
    configFile: fileURLToPath(
      new URL('../../examples/react/vite.config.ts', import.meta.url)
    ),
    root: fileURLToPath(
      new URL('../../examples/react/callbacks', import.meta.url)
    ),
    mode: 'development',
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: true }
  })
  try {
    await server.listen()
    const address = server.httpServer!.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing local development port.')
    await page.goto(`http://127.0.0.1:${address.port}/`)
    const status = page.locator('#react-extension-status')
    await expect(status).toHaveAttribute('data-state', /\S+/)
    const state = async () =>
      JSON.parse((await status.getAttribute('data-state'))!) as {
        factories: number
        active: number
        disposals: number
      }
    await expect.poll(async () => (await state()).active).toBe(1)
    const initial = await state()
    expect(initial.factories).toBeGreaterThanOrEqual(2)
    expect(initial.disposals).toBe(initial.factories - 1)
    await page
      .getByRole('button', { name: 'Hide source panel', exact: true })
      .click()
    await expect.poll(async () => (await state()).active).toBe(0)
    await page
      .getByRole('button', { name: 'Show source panel', exact: true })
      .click()
    await expect.poll(async () => (await state()).active).toBe(1)
    expect((await state()).factories).toBeGreaterThan(initial.factories)
  } finally {
    try {
      await page.goto('about:blank')
    } finally {
      await server.close()
    }
  }
})
