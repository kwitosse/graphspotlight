import { expect, test } from '@playwright/test'

for (const width of [320, 390, 1280]) {
  test(
    'dependency-schedule edits, rejects and resets at ' + width + 'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto(
        '/storybook/iframe.html?id=dependency-schedule--edit-review-input'
      )
      const schedule = page.getByRole('region', {
        name: 'Dependency schedule',
        exact: true
      })
      const select = schedule.getByRole('combobox', {
        name: 'Review predecessor'
      })
      const dependencies = schedule.getByRole('list', {
        name: 'Saved dependencies'
      })
      const desk = schedule.getByRole('region', { name: 'Desk' })
      const apply = schedule.getByRole('button', { name: 'Apply dependency' })
      const reset = schedule.getByRole('button', { name: 'Reset schedule' })
      const result = schedule.getByRole('status', { name: 'Edit result' })
      await expect(desk).toContainText('05-11 to 05-11')
      const initial = await dependencies.innerText()
      await select.focus()
      await page.keyboard.press('ArrowDown')
      await expect(select).toHaveValue('proof')
      expect(await dependencies.innerText()).toBe(initial)
      await page.keyboard.press('Tab')
      await expect(apply).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(desk).toContainText('05-14 to 05-14')
      await expect(result).toContainText('review-input')
      const accepted = await dependencies.innerText()
      expect(accepted).toContain('proof → review')
      await select.selectOption('handoff')
      await apply.click()
      await expect(result).toContainText('cycle')
      expect(await dependencies.innerText()).toBe(accepted)
      await expect(desk).toContainText('05-14 to 05-14')
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(width)
      await reset.focus()
      await page.keyboard.press('Space')
      await expect(reset).toBeFocused()
      await expect(select).toHaveValue('brief')
      expect(await dependencies.innerText()).toBe(initial)
      await expect(desk).toContainText('05-11 to 05-11')
    }
  )
}
