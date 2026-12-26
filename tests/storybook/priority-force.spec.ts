import { expect, test } from '@playwright/test'

test('priority-force compares independent spring and mass changes in a real Worker', async ({
  page
}) => {
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  await page.goto('/storybook/iframe.html?id=priority-force--compare-impulses')
  const status = page.getByRole('status')
  const agreement = async () => {
    // The status is empty while the Worker recalculates.
    let difference = NaN
    await expect
      .poll(async () => {
        const text = await status.innerText()
        difference = parseFloat(
          text.split('CPU / Worker maximum position difference: ')[1] ?? ''
        )
        return difference
      })
      .not.toBeNaN()
    // Same d3 kernel, double precision, positions in a 200-unit fixture.
    expect(difference).toBeLessThanOrEqual(1e-10)
  }
  const travel = async (name: string) =>
    Number(
      await page
        .getByRole('row', { name: new RegExp('^' + name + ' ') })
        .getByRole('cell')
        .innerText()
    )
  await agreement()
  const priority = await travel('Priority'),
    peer = await travel('Peer')
  expect(priority).toBeGreaterThan(1)
  expect(peer).toBeGreaterThan(1)
  const mass = page.getByRole('combobox', { name: 'Priority mass' })
  await mass.focus()
  await mass.press('End')
  await expect(mass).toHaveValue('4')
  // The old result stays for a moment after the new value is shown.
  await expect.poll(() => travel('Priority')).toBeCloseTo(priority / 4, 2)
  await agreement()
  expect(await travel('Anchor')).toBe(0)
  expect(await travel('Peer')).toBe(peer)
  await page
    .getByRole('combobox', { name: /spring strength/ })
    .selectOption('0')
  await expect.poll(() => travel('Priority')).toBe(0)
  await agreement()
  expect(await travel('Peer')).toBe(0)
  expect(workers.some((url) => url.includes('simulation-worker'))).toBe(true)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText('nodeMass')
})
