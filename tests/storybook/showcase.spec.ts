import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const content = new URL(
  '../../apps/storybook/content/showcase/',
  import.meta.url
)

for (const file of readdirSync(content).sort()) {
  const stories: { id: string; title: string }[] = JSON.parse(
    readFileSync(new URL(file, content), 'utf8')
  )

  test(
    `${file.replace('.json', '')} examples stay simple and fit a phone`,
    { tag: file === 'frameworks.json' ? '@webgl' : [] },
    async ({ page }) => {
      test.setTimeout(20_000 * stories.length)
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))

      for (const { id, title } of stories)
        await test.step(id, async () => {
          await page.setViewportSize({ width: 390, height: 844 })
          await page.goto(`/storybook/iframe.html?id=${id}&viewMode=story`)
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            title
          )
          await expect(page.locator('.example-heading p')).not.toBeEmpty()
          await expect(page.locator('.example-hint')).toBeVisible()
          await expect(
            page
              .locator(
                '.example-stage canvas, .example-stage svg, .example-stage img'
              )
              .first()
          ).toBeVisible({ timeout: 20_000 })

          // One message for each example: a toolbar holds at most four controls.
          const controls = page
            .locator('.toolbar')
            .locator('visible=true')
            .locator('button, select, input:not([type=radio]), fieldset')
          expect(await controls.count(), id).toBeLessThanOrEqual(4)
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth
            ),
            `${id} fits a phone`
          ).toBe(true)
          expect(errors, id).toEqual([])
        })
    }
  )
}
