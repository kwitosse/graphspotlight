import { expect, test } from '@playwright/test'

const id = 'community-comparison--compare-boundaries'

for (const width of [320, 1280]) {
  test(
    'community-comparison exposes the same partitions visually and by keyboard at ' +
      width +
      'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/storybook/iframe.html?id=' + id)
      const panel = page.getByRole('region', { name: 'Community comparison' })
      await expect(
        panel.getByRole('heading', {
          name: 'Compare two ways to find communities',
          exact: true,
          level: 1
        })
      ).toBeVisible()
      const network = panel.getByRole('combobox', {
        name: 'Network',
        exact: true
      })
      const minimum = panel.getByRole('combobox', {
        name: 'Minimum link weight',
        exact: true
      })
      const method = panel.getByRole('combobox', {
        name: 'Color network by',
        exact: true
      })
      const groups = panel
        .getByRole('list', { name: 'Group memberships' })
        .getByRole('listitem')
      const graph = panel.getByRole('img')
      const canvas = graph.locator('canvas').first()
      const orangePixels = () =>
        canvas.evaluate((node) => {
          const surface = node as HTMLCanvasElement
          const pixels = surface
            .getContext('2d')!
            .getImageData(0, 0, surface.width, surface.height).data
          let count = 0
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i] === 145 &&
              pixels[i + 1] === 65 &&
              pixels[i + 2] === 32 &&
              pixels[i + 3] === 255
            )
              count++
          }
          return count
        })

      await expect(network).toHaveValue('1')
      await expect(groups).toHaveText(['A1, A2, A3', 'B1, B2, B3'])
      await expect.poll(orangePixels).toBeGreaterThan(0)
      const cutoff = panel.getByRole('region', {
        name: 'Strong-link components'
      })
      await expect(cutoff).toContainText('-0.029')
      await expect(cutoff).toContainText('20.25 of 38.25')

      await network.focus()
      await page.keyboard.press('Tab')
      await expect(minimum).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(minimum).toHaveValue('2')
      await expect(groups).toHaveText(['A1, A2, A3, B1, B2, B3'])
      await expect.poll(orangePixels).toBe(0)
      await page.keyboard.press('ArrowDown')
      await expect(groups).toHaveCount(2)
      await page.keyboard.press('Shift+Tab')
      await expect(network).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(network).toHaveValue('2')
      await expect(
        panel.getByRole('region', { name: 'Weighted votes' })
      ).toContainText('0.167')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(method).toBeFocused()
      await page.keyboard.press('ArrowUp')
      await expect(panel.getByRole('status')).toContainText(
        'Weighted votes · 2 groups'
      )
      await page.keyboard.press('ArrowUp')
      await expect(panel.getByRole('status')).toContainText(
        'Unit votes · 1 group'
      )

      await network.selectOption({ label: 'One-way handoff' })
      await expect(groups).toHaveText(['A1, A2, A3', 'B1, B2, B3', 'QA'])
      const originalLinks = panel.getByText('Original links and weights', {
        exact: true
      })
      await originalLinks.focus()
      await page.keyboard.press('Enter')
      await expect(
        panel.getByText('A3 → B1 · weight 2', { exact: true })
      ).toBeVisible()
      await expect(
        panel.getByText('B3 → QA · weight 0', { exact: true })
      ).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width)
    }
  )
}
