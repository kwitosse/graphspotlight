import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'

let browser, inputBundle
before(async () => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: fileURLToPath(
        new URL('../packages/interactions/', import.meta.url)
      ),
      contents: [
        'import { attachGraphInput } from "@graphspotlight/interactions"',
        'import { createViewport } from "@graphspotlight/renderer"',
        'globalThis.attachGraphInput = attachGraphInput',
        'globalThis.createViewport = createViewport'
      ].join('\n')
    },
    bundle: true,
    write: false
  })
  inputBundle = outputFiles[0].text
  browser = await chromium.launch()
})
after(async () => browser?.close())

async function dispatchWheel(targetName) {
  const page = await browser.newPage()
  try {
    await page.addScriptTag({ content: inputBundle })
    return await page.evaluate(async (targetName) => {
      const { document, HTMLCanvasElement, attachGraphInput, createViewport } =
        globalThis
      const frame = document.createElement('iframe')
      const loaded = new Promise((resolve) =>
        frame.addEventListener('load', resolve, { once: true })
      )
      frame.src = 'about:blank'
      document.body.append(frame)
      await loaded
      const child = frame.contentWindow
      const surface = child.document.createElement('section')
      const canvas = child.document.createElement('canvas')
      const overlay = child.document.createElement('button')
      surface.style.touchAction = 'pan-y'
      surface.append(canvas, overlay)
      child.document.body.append(surface)
      let viewport = createViewport({ width: 400, height: 300 })
      const detach = attachGraphInput(
        surface,
        {
          getViewport: () => viewport,
          setViewport: (next) => {
            viewport = next
          },
          getInteractionState: () => ({}),
          setInteractionState: () => {},
          store: { updateNodePosition: () => {} }
        },
        { pick: () => null }
      )
      const event = new child.WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: 50,
        clientY: 50,
        deltaY: 120
      })
      const target = targetName === 'canvas' ? canvas : overlay
      target.dispatchEvent(event)
      detach()
      return {
        foreignCanvas:
          !(canvas instanceof HTMLCanvasElement) &&
          canvas instanceof child.HTMLCanvasElement,
        zoom: viewport.zoom,
        consumed: event.defaultPrevented,
        touchAction: surface.style.touchAction
      }
    }, targetName)
  } finally {
    await page.close()
  }
}

test('Q2 zooms a direct Canvas in a foreign document via DOM input', async () => {
  const result = await dispatchWheel('canvas')
  assert.equal(result.foreignCanvas, true)
  assert.equal(result.consumed, true)
  assert.ok(result.zoom < 1)
})

test('C3 preserves a foreign-document overlay and restores the host style', async () => {
  const result = await dispatchWheel('overlay')
  assert.deepEqual(result, {
    foreignCanvas: true,
    zoom: 1,
    consumed: false,
    touchAction: 'pan-y'
  })
})
