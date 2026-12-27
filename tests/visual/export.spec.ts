import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { expect, test } from '@playwright/test'

import { bundle } from './bundle'
import type { ExportFormat } from './export-page'
import { CANVAS_ONLY, EXPORT_SCENE_NAMES } from './export-scene-names'

const pdfjs = path.dirname(
  createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
)
const fonts = (
  [
    ['Regular', 400],
    ['Bold', 700]
  ] as const
).map(
  ([name, weight]) =>
    [
      readFileSync(
        path.join(pdfjs, `standard_fonts/LiberationSans-${name}.ttf`),
        'base64'
      ),
      weight
    ] as const
)
let script: string
test.beforeAll(async () => {
  script = await bundle('export-page.ts')
})

/** Largest share of the drawn pixels that may differ clearly. */
const LIMIT = 0.015
/** `EXPORT_REPORT=folder pnpm test:visual` keeps the pictures and the shares. */
const report = process.env.EXPORT_REPORT

for (const backend of ['canvas', 'webgl'] as const)
  for (const pixelRatio of [1, 2])
    test.describe(`${backend} at ${pixelRatio} pixels per CSS pixel`, () => {
      test.use({ deviceScaleFactor: pixelRatio })
      const names = EXPORT_SCENE_NAMES.filter(
        (name) => backend === 'canvas' || !CANVAS_ONLY.includes(name)
      )
      for (const name of names)
        test(`${name}: every export looks like the screen`, async ({
          page
        }, info) => {
          await page.setContent(
            '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
          )
          await page.addScriptTag({ content: script, type: 'module' })
          for (const font of fonts)
            await page.evaluate(
              ([data, weight]) => window.exportCheck.useFont(data, weight),
              font
            )
          await page.evaluate(
            ([scene, drawer]) => window.exportCheck.draw(scene, drawer),
            [name, backend] as const
          )
          // Images and effects load, and a WebGL frame reaches the screen.
          await page.waitForTimeout(700)
          const picture = await page.locator('#graph').screenshot()
          const screen = `data:image/png;base64,${picture.toString('base64')}`
          for (const format of ['png', 'svg', 'pdf'] satisfies ExportFormat[]) {
            const exported = await page.evaluate(
              (type) => window.exportCheck.exported(type),
              format
            )
            const { share, marked } = await page.evaluate(
              ([a, b]) => window.exportCheck.compare(a, b),
              [screen, exported] as const
            )
            const files = { screen, [format]: exported, different: marked }
            for (const [title, url] of Object.entries(files)) {
              const body = Buffer.from(url.split(',')[1], 'base64')
              if (share >= LIMIT)
                await info.attach(`${format}: ${title}`, {
                  body,
                  contentType: 'image/png'
                })
              if (report)
                writeFileSync(
                  path.join(
                    report,
                    `${backend}-${pixelRatio}-${name}-${format}-${title}.png`
                  ),
                  body
                )
            }
            if (report)
              appendFileSync(
                path.join(report, 'shares.txt'),
                `${backend} ${pixelRatio} ${name} ${format} ${(share * 100).toFixed(2)} %\n`
              )
            expect.soft(share, format).toBeLessThan(LIMIT)
          }
        })
    })

test('the pages of a PDF fit together without a gap', async ({
  page
}, info) => {
  await page.setContent(
    '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
  )
  await page.addScriptTag({ content: script, type: 'module' })
  for (const font of fonts)
    await page.evaluate(
      ([data, weight]) => window.exportCheck.useFont(data, weight),
      font
    )
  await page.evaluate(() => window.exportCheck.draw('groups', 'canvas'))
  const { pages, single, glued } = await page.evaluate(() =>
    window.exportCheck.glued()
  )
  // 480 by 360 points on pages that each show 200 by 160 of them.
  expect(pages).toBe(9)
  const { share, marked } = await page.evaluate(
    ([one, two]) => window.exportCheck.compare(one, two),
    [single, glued]
  )
  for (const [name, url] of Object.entries({ single, glued, marked }))
    await info.attach(name, {
      body: Buffer.from(url.split(',')[1], 'base64'),
      contentType: 'image/png'
    })
  expect(share).toBeLessThan(0.002)
})
