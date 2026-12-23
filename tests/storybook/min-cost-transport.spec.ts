import { expect, test } from '@playwright/test'

const storyId = 'min-cost-transport--plan-shipment'
const title = 'Plan the lowest-cost shipment'

for (const width of [320, 1280]) {
  test(
    'min-cost-transport solves and clears certified plans at ' + width + 'px',
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: 850 })
      const coverage = await (
        await request.get('/storybook/coverage.json')
      ).json()
      const index = await (await request.get('/storybook/index.json')).json()
      expect(
        coverage.stories.find(({ id }: { id: string }) => id === storyId).title
      ).toBe(title)
      expect(index.entries[storyId].name).toBe('Plan the lowest-cost shipment')
      await page.goto('/storybook/iframe.html?id=' + storyId)
      const panel = page.getByRole('region', { name: 'Transport planner' })
      await expect(
        panel.getByRole('heading', { name: title, level: 1, exact: true })
      ).toBeVisible()
      const select = panel.getByRole('combobox', {
        name: 'Network',
        exact: true
      })
      const solve = panel.getByRole('button', { name: 'Solve shipment' })
      const limit = panel.getByRole('checkbox', {
        name: 'Try a 100-scan work limit'
      })
      const status = panel.getByRole('status')
      const table = panel.getByRole('table', {
        name: 'Lane costs and shipments'
      })
      const hub = table.getByRole('row').filter({ hasText: 'North → Hub' })
      const canvas = panel.getByRole('img').locator('canvas').first()
      const fullLanePixels = () =>
        canvas.evaluate((node) => {
          const surface = node as HTMLCanvasElement
          const pixels = surface
            .getContext('2d')!
            .getImageData(0, 0, surface.width, surface.height).data
          let count = 0
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i] === 152 &&
              pixels[i + 1] === 70 &&
              pixels[i + 2] === 20 &&
              pixels[i + 3] === 255
            )
              count++
          }
          return count
        })

      await expect(status).toHaveText('Ready to compute a shipment plan.')
      await expect(table.getByText('—', { exact: true })).toHaveCount(6)
      await select.focus()
      await page.keyboard.press('Tab')
      await expect(solve).toBeFocused()
      await page.keyboard.press('Space')
      await expect(status).toHaveText(
        'Optimal · 7 of 7 units shipped · Total transport cost €26.50.'
      )
      await expect(hub).toContainText('3 (full)')
      await expect(
        table
          .getByRole('row')
          .filter({ hasText: 'Hub → East' })
          .getByRole('cell')
          .last()
      ).toHaveText('0')
      await expect.poll(fullLanePixels).toBeGreaterThan(0)

      await page.keyboard.press('Tab')
      await expect(limit).toBeFocused()
      await page.keyboard.press('Space')
      await expect(status).toHaveText('Ready to compute a shipment plan.')
      await page.keyboard.press('Shift+Tab')
      await expect(solve).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(status).toHaveText(
        'Work limit reached after 100 arc scans. Feasibility unresolved for this run.'
      )
      await expect(table.getByText('—', { exact: true })).toHaveCount(6)
      await expect.poll(fullLanePixels).toBe(0)
      await limit.uncheck()

      await select.selectOption({ label: 'Restricted hub' })
      await expect(status).toHaveText('Ready to compute a shipment plan.')
      await solve.click()
      await expect(status).toContainText('€33.50')
      const benchmark = panel.getByRole('button', {
        name: 'Compare maximum flow'
      })
      await benchmark.click()
      await expect(
        panel.getByText(
          'Maximum throughput 7 units · Minimum cut 7 units · Cost of this capacity-only allocation €37.00.',
          { exact: true }
        )
      ).toBeVisible()

      await select.selectOption({ label: 'Infeasible lanes' })
      await solve.click()
      await expect(status).toHaveText(
        'Infeasible · Lanes can carry only 4 of 7 required units.'
      )
      await expect(table.getByText('—', { exact: true })).toHaveCount(6)
      await benchmark.click()
      await expect(
        panel.getByText(/Maximum throughput 4 units · Minimum cut 4 units/)
      ).toBeVisible()

      await select.selectOption({ label: 'Unbalanced orders' })
      await solve.click()
      await expect(status).toHaveText(
        'Infeasible · 7 units of supply and 8 of demand do not balance.'
      )
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width)
    }
  )
}
