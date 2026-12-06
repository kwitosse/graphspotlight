import { expect, test } from '@playwright/test'

for (const width of [320, 1280]) {
  test(
    'hidden-relay-bridges traces and restores original transfers at ' +
      width +
      'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 })
      await page.goto(
        '/storybook/iframe.html?id=hidden-relay-bridges--trace-original-transfers'
      )
      const panel = page.getByRole('region', { name: 'Transfer connections' })
      const originals = panel.getByRole('list', {
        name: 'Original connections'
      })
      const nodes = panel.getByRole('list', { name: 'Visible nodes' })
      const status = panel.getByRole('status')
      await expect(originals.getByRole('listitem')).toHaveCount(10)
      const baseline = await originals.innerText()
      const hide = panel.getByRole('button', { name: 'Hide both relays' })
      await hide.focus()
      await page.keyboard.press('Space')
      await expect(status).toContainText('Virtual links: 2')
      await expect(originals.getByRole('listitem')).toHaveCount(2)
      await expect(originals).toContainText('shelf-link · bind ↔ shelf')
      const canvas = panel.getByRole('img').locator('canvas').first()
      await expect
        .poll(() =>
          canvas.evaluate((el) => {
            const c = el as HTMLCanvasElement
            const pixels = c
              .getContext('2d')!
              .getImageData(0, 0, c.width, c.height).data
            for (let i = 0; i < pixels.length; i += 4)
              if (
                pixels[i] === 146 &&
                pixels[i + 1] === 82 &&
                pixels[i + 2] === 11
              )
                return true
            return false
          })
        )
        .toBe(true)
      const limit = panel.getByRole('checkbox', {
        name: 'Limit to one virtual link'
      })
      await limit.check()
      await expect(status).toContainText('Partial results (outputs)')
      await expect(panel.locator('summary')).toHaveCount(1)
      await limit.uncheck()
      const summary = panel.getByText('Virtual link desk → print', {
        exact: true
      })
      await summary.focus()
      await page.keyboard.press('Enter')
      const transfers = panel.getByRole('list', {
        name: 'Original transfers to print'
      })
      await expect(transfers.getByRole('listitem')).toHaveText([
        '10 · desk → 7',
        'west-print · 7 → print'
      ])
      await page.keyboard.press('Tab')
      await expect(
        panel.getByRole('button', { name: 'Reveal this path' })
      ).toBeFocused()
      await page.keyboard.press('Space')
      await expect(
        panel.getByRole('heading', { name: 'Visible nodes' })
      ).toBeFocused()
      await expect(nodes).toContainText('West relay (7)')
      await expect(nodes).not.toContainText('East relay')
      await expect(transfers).toContainText('east-print')
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width)
      await panel.getByRole('button', { name: 'Show all originals' }).click()
      await expect(originals.getByRole('listitem')).toHaveCount(10)
      expect(await originals.innerText()).toBe(baseline)
      await expect(panel.locator('summary')).toHaveCount(0)
    }
  )
}
