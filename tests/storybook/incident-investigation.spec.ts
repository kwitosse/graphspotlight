import { test } from '@playwright/test'
import { checkIncidentInvestigation } from './incident-investigation-check.mjs'

for (const width of [320, 390, 1440]) {
  test(
    'harbor handover coordinates native input and archives at ' + width,
    async ({ browser, baseURL }) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        hasTouch: width <= 390
      })
      try {
        await page.goto(
          baseURL +
            '/storybook/iframe.html?id=incident-investigation--harbor-handover&viewMode=story'
        )
        await checkIncidentInvestigation(page, { touch: width <= 390 })
      } finally {
        await page.close()
      }
    }
  )
}
