// Run against a private compact-v1 stage. No network beyond the loopback site.
import { chromium, webkit, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { log } from 'node:console'
import { URL } from 'node:url'

const baseURL = 'http://127.0.0.1:8787'
const media = baseURL + '/media/launch-preview.mp4'
for (const type of [chromium, webkit]) {
  const browser = await type.launch()
  try {
    for (const width of [320, 390, 1280]) {
      const mobile = width < 1280
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: 844 },
        isMobile: mobile,
        hasTouch: mobile,
        reducedMotion: 'reduce',
        colorScheme: width === 390 ? 'dark' : 'light'
      })
      const requests = []
      const external = []
      await page.route('**/*', (route) => {
        const request = route.request()
        if (request.url() === media) requests.push(request)
        if (new URL(request.url()).origin === baseURL) return route.continue()
        external.push(request.url())
        return route.abort()
      })
      await page.goto('/')
      await expect(page.locator('#hero-graph')).toHaveAttribute(
        'data-ready',
        'true'
      )
      await expect(
        page.getByRole('link', { name: 'MIT license · npm alpha' })
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: /Browse examples/i }).first()
      ).toBeVisible()
      const section = page.locator('#launch-preview')
      const video = section.locator('video')
      const button = section.getByRole('button', { name: /Play 16s/ })
      await expect(button).toBeVisible()
      const direct = section.getByRole('link', { name: /Open MP4/ })
      await expect(direct).toBeVisible()
      assert.equal(await direct.evaluate((a) => a.href), media)
      for (const link of await section.locator('.music-credit a').all()) {
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('rel', /noreferrer/)
      }
      assert.deepEqual(external, [])
      assert.equal(requests.length, 0)
      assert.equal(await video.getAttribute('src'), null)
      const response = page.waitForResponse(media)
      if (mobile) await button.tap()
      else {
        await button.focus()
        await page.keyboard.press('Enter')
      }
      const file = await response
      assert.equal(file.status(), 200)
      assert.equal(file.headers()['content-type'].split(';')[0], 'video/mp4')
      assert.equal(requests.length, 1)
      assert.equal(requests[0].headers().referer, undefined)
      assert.equal(requests[0].headers().range, undefined)
      const bytes = await file.body()
      assert.equal(bytes.length, 3523114)
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        'a2924bccbd5862f6a299b0ea4d5b2803cca2b15e8cf13ed374a9c6625f09079e'
      )
      await expect(video).toBeVisible()
      const status = section.getByRole('status')
      await expect
        .poll(
          () =>
            video.evaluate(
              (v) =>
                v.currentTime > 0 ||
                !!v.error ||
                v.parentElement
                  .querySelector('[role=status]')
                  .textContent.includes('Press Play')
            ),
          { timeout: 12000 }
        )
        .toBeTruthy()
      if (await video.evaluate((v) => v.currentTime > 0)) {
        await video.evaluate((v) => {
          v.pause()
          v.currentTime = 10
        })
        await expect
          .poll(() =>
            video.evaluate(
              (v) =>
                !v.seeking &&
                v.videoWidth === 1920 &&
                Math.abs(v.currentTime - 10) < 0.1
            )
          )
          .toBeTruthy()
        log(type.name(), width, 'played and sought')
      } else {
        await expect(status).toContainText(/Open MP4|Press Play/)
        const fallback = await page.request.get(
          await direct.evaluate((a) => a.href)
        )
        assert.equal(fallback.status(), 200)
        assert.deepEqual(await fallback.body(), bytes)
        log(type.name(), width, 'manual fallback', await status.textContent())
      }
      assert.ok(
        await page
          .locator('html')
          .evaluate((e) => e.scrollWidth <= e.clientWidth)
      )
      await section.getByRole('button', { name: 'Close preview' }).click()
      await expect(video).toBeHidden()
      assert.equal(await video.getAttribute('src'), null)
      assert.equal(requests.length, 1)
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
