import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import { scenes } from './scenes'

let script: string
test.beforeAll(async () => {
  script = await bundle()
})

async function open(page: Page): Promise<void> {
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  await page.addScriptTag({ content: script })
}

async function screenshot(
  page: Page,
  name: string,
  backend: 'canvas' | 'webgl'
): Promise<{ url: string; report: string }> {
  await open(page)
  const report = await page.evaluate(
    ([scene, drawer]) => window.visual.draw(scene, drawer),
    [name, backend] as const
  )
  // Effects such as a fade end, and a WebGL frame reaches the screen.
  await page.waitForTimeout(400)
  const image = await page.locator('#graph').screenshot()
  return { url: `data:image/png;base64,${image.toString('base64')}`, report }
}

for (const [name, { text }] of Object.entries(scenes)) {
  test(`${name}: Canvas looks like its reference`, async ({ page }) => {
    test.skip(text === true, 'Text depends on the installed fonts.')
    const { url } = await screenshot(page, name, 'canvas')
    const file = fileURLToPath(
      new URL(`./reference/${name}.png`, import.meta.url)
    )
    if (process.env.UPDATE_VISUALS)
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
    expect(existsSync(file), 'Run with UPDATE_VISUALS=1 first.').toBe(true)
    const reference = `data:image/png;base64,${readFileSync(file, 'base64')}`
    expect(await difference(page, url, reference)).toBeLessThan(0.01)
  })

  test(`${name}: WebGL looks like Canvas`, async ({ page }) => {
    const canvas = await screenshot(page, name, 'canvas')
    const webgl = await screenshot(page, name, 'webgl')
    expect(await difference(page, canvas.url, webgl.url)).toBeLessThan(0.02)
  })

  for (const format of ['exportPng', 'exportSvg'] as const)
    test(`${name}: ${format} looks like the screen`, async ({ page }) => {
      const { url } = await screenshot(page, name, 'canvas')
      const exported = await page.evaluate(
        (method) => window.visual[method](),
        format
      )
      expect(await difference(page, url, exported)).toBeLessThan(0.02)
    })
}

const difference = (page: Page, one: string, two: string): Promise<number> =>
  page.evaluate(([a, b]) => window.visual.compare(a, b), [one, two] as const)
