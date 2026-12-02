import { test, expect } from '@playwright/test'

for (const story of [
  'visuals-demos--vanilla-elk-layout',
  'elk-arrangement--inspect-exchange'
]) {
  test(`ELK worker and visible source link agree in ${story}`, async ({
    page
  }) => {
    const observed = page.waitForEvent('worker', {
      predicate: (w) => /\/elk(?:\.worker|-arrangement-worker)-/.test(w.url())
    })
    await page.goto('/storybook/?path=/story/' + story)
    const canvas = page.frameLocator('#storybook-preview-iframe')
    const frame = story.startsWith('visuals-')
      ? canvas.frameLocator('iframe.catalog-preview')
      : canvas
    const link = frame.getByRole('link', { name: 'ELK source and licenses' })
    await expect(link).toBeVisible()
    const href = await link.evaluate((a: HTMLAnchorElement) => a.href)
    if (story === 'visuals-demos--vanilla-elk-layout')
      await frame.getByRole('button', { name: 'Route cards with ELK' }).click()
    const worker = await observed
    const script = await page.request.get(worker.url())
    expect(script.ok()).toBe(true)
    const notice = (await script.text()).match(
      /Source and licenses: (\S+) \*\//
    )
    expect(notice).toBeTruthy()
    expect(new URL(notice![1], worker.url()).href).toBe(href)
    const response = await page.request.get(href)
    expect(response.ok()).toBe(true)
    const content = await response.text()
    expect(content).toContain('Copyright (c) 2021 Kiel University and others.')
    expect(content).toContain('codeload.github.com/eclipse-elk/elk/tar.gz/')
  })
}
