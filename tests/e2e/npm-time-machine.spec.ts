import { expect, test, type Page } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const path = '/react/npm-time-machine/'

function parts(page: Page) {
  return {
    canvas: page.locator('.graph canvas').first(),
    details: page.getByRole('region', { name: 'Details' }),
    time: page.getByRole('slider', { name: 'Time' })
  }
}

test('plays at once, can be paused and shows the latest month', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  const { canvas, details, time } = parts(page)
  await expect(canvas).toBeVisible()
  await expect
    .poll(async () => Number(await time.inputValue()))
    .toBeGreaterThan(0.02)
  await page.getByRole('button', { name: 'Pause' }).click()
  const stopped = await time.inputValue()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await page.waitForTimeout(400)
  await expect(time).toHaveValue(stopped)

  await time.focus()
  await time.press('End')
  await expect(time).toHaveAttribute('aria-valuetext', 'Dec 2026')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    '62 packages installed'
  )
  expect(errors).toEqual([])
})

test('jumps to a big change and explains a package', async ({ page }) => {
  await page.goto(`${path}#webpack@2018-03`)
  const { details, time } = parts(page)
  const heading = details.getByRole('heading', { level: 2 })
  await details.getByRole('button', { name: /^Nov 2020/ }).click()
  await expect(time).toHaveAttribute('aria-valuetext', 'Nov 2020')
  await expect(details.getByText('Nov 2020 · webpack 5.3.2')).toBeVisible()

  await details.getByRole('button', { name: /^Feb 2017/ }).click()
  await details.getByRole('button', { name: /^node-libs-browser/ }).click()
  await expect(heading).toHaveText('node-libs-browser')
  await expect(details.getByText('Installed in Feb 2017.')).toBeVisible()
  await details.getByRole('button', { name: 'crypto-browserify' }).click()
  await expect(heading).toHaveText('crypto-browserify')
  const way = details.locator('h3:text-is("Why it is there") + ul')
  await expect(way.getByRole('button')).toHaveText([
    'webpack',
    'node-libs-browser',
    'crypto-browserify'
  ])

  // The last month of a span is one with the package.
  await way.getByRole('button', { name: 'node-libs-browser' }).click()
  await expect(
    details.getByRole('button', { name: 'Aug 2015 – Oct 2020' })
  ).toBeVisible()
  await details.getByRole('button', { name: 'Overview' }).click()
  await expect(heading).toContainText('packages installed')
})

test('opens a link at its month and shares it', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(page)
  await page.goto(`${path}#webpack@2018-03`)
  const { details, time } = parts(page)
  await expect(time).toHaveAttribute('aria-valuetext', 'Mar 2018')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    '245 packages installed'
  )
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  expect(await readClipboard(page)).toMatch(
    /npm-time-machine\/#webpack@2018-03$/
  )

  await page.getByLabel('npm install').selectOption('express')
  await expect(page).toHaveURL(/#express$/)
  await expect(details.getByText(/· express /)).toBeVisible()
})

test('stays usable with a month that does not exist', async ({ page }) => {
  await page.goto(`${path}#webpack@1999-01`)
  const { details, time } = parts(page)
  await expect(time).toHaveAttribute('aria-valuetext', 'Apr 2012')
  await expect(details.getByText('Apr 2012 · webpack 0.2.8')).toBeVisible()
  await page.goto('about:blank')
  await page.goto(`${path}#webpack@2018-13`)
  await expect(time).toBeVisible()
})

test('does not play with reduced motion and fits a phone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  const { canvas, details, time } = parts(page)
  await expect(canvas).toBeVisible()
  await expect(time).toHaveAttribute('aria-valuetext', 'Dec 2026')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await expect(details.getByText('Dec 2026 · webpack')).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  // The start of the details comes into view after a choice far down the page.
  await details
    .locator('h3:text-is("What brings the most") + ul')
    .getByRole('button')
    .last()
    .click()
  await expect(
    details.getByRole('button', { name: 'Overview' })
  ).toBeInViewport()
})
