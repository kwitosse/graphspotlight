import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import * as canvas from '@napi-rs/canvas'
import { expect, test } from '@playwright/test'

import { bundle } from './bundle'
import { EXPORT_SCENE_NAMES, type ExportSceneName } from './export-scene-names'

const pdfjs = path.dirname(
  createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
)
const fonts = (
  [
    ['Regular', 400],
    ['Bold', 700]
  ] as const
).map(([name, weight]) => ({
  data: readFileSync(
    path.join(pdfjs, `standard_fonts/LiberationSans-${name}.ttf`)
  ),
  family: 'Liberation Sans',
  weight
}))
/** Largest share of the drawn pixels that may differ clearly. */
const LIMIT = 0.015
/** These draw something that needs a canvas, also in an SVG. */
const WITH_PICTURES: readonly ExportSceneName[] = ['decorations', 'cards']
/** `SERVER_REPORT=folder` keeps the pictures. */
const report = process.env.SERVER_REPORT

let script: string
let server: typeof import('./server-pictures')
// eslint-disable-next-line no-empty-pattern -- Playwright needs the pattern.
test.beforeAll(async ({}, info) => {
  script = await bundle('export-page.ts')
  const file = path.join(
    info.project.outputDir,
    `server-${info.workerIndex}.mjs`
  )
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, await bundle('server-pictures.ts', 'node'))
  server = (await import(pathToFileURL(file).href)) as typeof server
})

const RATIO = 2
test.use({ deviceScaleFactor: RATIO })
for (const name of EXPORT_SCENE_NAMES)
  test(`${name}: the picture of a server looks like the screen`, async ({
    page
  }, info) => {
    await page.setContent(
      '<style>body{margin:0}#graph{width:640px;height:480px}</style><div id="graph"></div>'
    )
    await page.addScriptTag({ content: script, type: 'module' })
    for (const { data, weight } of fonts)
      await page.evaluate(
        ([base64, value]) => window.exportCheck.useFont(base64, value),
        [data.toString('base64'), weight] as const
      )
    await page.evaluate(
      (scene) => window.exportCheck.draw(scene, 'canvas'),
      name
    )
    await page.waitForTimeout(700)
    const screen = `data:image/png;base64,${(await page.locator('#graph').screenshot()).toString('base64')}`

    const { png, svg, plainSvg } = await server.drawScene(
      name,
      canvas,
      fonts,
      RATIO
    )
    const pictures: Record<string, string> = { png: png.dataUrl }
    for (const [title, { svg: markup }] of Object.entries({ svg, plainSvg }))
      if (title === 'svg' || !WITH_PICTURES.includes(name))
        pictures[title] = await page.evaluate(
          ([text, ratio]) => window.exportCheck.svgPicture(text, ratio),
          [markup, RATIO] as const
        )
    for (const [title, picture] of Object.entries(pictures)) {
      const { share, marked } = await page.evaluate(
        ([a, b]) => window.exportCheck.compare(a, b),
        [screen, picture] as const
      )
      for (const [kind, url] of Object.entries({ screen, picture, marked })) {
        const body = Buffer.from(url.split(',')[1]!, 'base64')
        if (share >= LIMIT)
          await info.attach(`${title}: ${kind}`, {
            body,
            contentType: 'image/png'
          })
        if (report)
          writeFileSync(path.join(report, `${name}-${title}-${kind}.png`), body)
      }
      if (report) console.log(`${name} ${title} ${(share * 100).toFixed(2)} %`)
      expect.soft(share, title).toBeLessThan(LIMIT)
    }
  })
