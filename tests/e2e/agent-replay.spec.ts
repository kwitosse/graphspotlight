import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const path = '/react/agent-replay/'

const session = [
  { type: 'user', message: { content: 'Rename <img src=x onerror=alert(1)>' } },
  {
    type: 'assistant',
    message: {
      id: 'm1',
      content: [
        {
          type: 'tool_use',
          id: 't1',
          name: 'Edit',
          input: { file_path: 'a.ts', old_string: 'old', new_string: 'new' }
        }
      ]
    }
  },
  {
    type: 'user',
    message: {
      content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }]
    }
  }
]
  .map((line, index) =>
    JSON.stringify({
      ...line,
      uuid: `u${index}`,
      timestamp: `2026-01-01T00:00:0${index}Z`
    })
  )
  .join('\n')

function parts(page: Page) {
  return {
    graph: page.locator('.graph'),
    details: page.getByRole('region', { name: 'Details' }),
    time: page.getByRole('slider', { name: 'Time' })
  }
}

test('plays the example at once and can be paused and searched', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  const { graph, details, time } = parts(page)
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  await expect
    .poll(async () => Number(await time.inputValue()))
    .toBeGreaterThan(500)
  await page.getByRole('button', { name: 'Pause' }).click()
  // Count steps, not slider notches: the next step can be a few ms away.
  const shown = async () =>
    Number(
      /(\d+) of 29 steps/.exec((await graph.getAttribute('aria-label'))!)![1]
    )
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  const stopped = await shown()
  await page.getByRole('button', { name: 'Next step' }).click()
  await expect.poll(shown).toBe(stopped + 1)

  await time.focus()
  await time.press('End')
  await expect(graph).toHaveAttribute('aria-label', /29 of 29 steps/)
  await expect(details.locator('.totals')).toContainText('2')
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible()

  // The file leads to its steps, and a step to its change.
  await details.getByRole('button', { name: /^src\/money\.js/ }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'src/money.js'
  )
  await details.getByRole('button', { name: /^Change money\.js/ }).click()
  await expect(details.getByLabel('Change')).toContainText('Math.round')
  await expect(page).toHaveURL(/#step=\d+$/)
  await details.getByRole('button', { name: 'Overview' }).click()
  await expect(page).not.toHaveURL(/#/)
  expect(errors).toEqual([])
})

test('opens a link at its step and shares it', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(page)
  await page.goto(`${path}#step=2`)
  const { details } = parts(page)
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'npm test'
  )
  await expect(details.getByLabel('Result')).toContainText('not ok')
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByText('Link copied')).toBeVisible()
  expect(await readClipboard(page)).toMatch(/agent-replay\/#step=2$/)
})

test('plays an own session as plain text without a link', async ({ page }) => {
  const requests: string[] = []
  await page.goto(path)
  await page.getByRole('button', { name: 'Open your session' }).click()
  const dialog = page.getByRole('dialog')
  const input = dialog.locator('input[type=file]')
  page.on('request', (request) => {
    // The page can still load parts of its own code.
    if (/^https?:/.test(request.url()) && request.resourceType() !== 'script')
      requests.push(request.url())
  })
  await input.setInputFiles({
    name: 'notes.jsonl',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello')
  })
  await expect(dialog.getByRole('status')).toContainText('No steps')
  await input.setInputFiles({
    name: 'session.jsonl',
    mimeType: 'text/plain',
    buffer: Buffer.from(session)
  })
  await expect(dialog).toHaveCount(0)
  const { details, graph } = parts(page)
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'Rename <img src=x onerror=alert(1)>'
  )
  await expect(graph).toHaveAttribute('aria-label', /2 of 2 steps/)
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0)
  await details.getByRole('button', { name: /^Change a\.ts/ }).click()
  await expect(details.getByLabel('Change')).toContainText('+ new')
  await expect(page).not.toHaveURL(/#/)
  expect(requests).toEqual([])

  await page.getByRole('button', { name: 'Show the example' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'Fix the checkout total'
  )
})

test('stops following when the person moves the graph', async ({ page }) => {
  await page.goto(path)
  const follow = page.getByRole('button', { name: 'Follow the agent' })
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  await expect(follow).toHaveCount(0)
  await page.locator('.graph').hover()
  await page.mouse.wheel(0, -200)
  await follow.click()
  await expect(follow).toHaveCount(0)
})

test('shows the finished graph with reduced motion and fits a phone', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  await expect(page.locator('.graph')).toHaveAttribute(
    'aria-label',
    /29 of 29 steps/
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save image' }).click()
  expect((await download).suggestedFilename()).toBe('agent-run.png')
})
