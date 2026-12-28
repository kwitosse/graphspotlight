// Runs in the browser: React components as nodes, with edges between them.
import React from 'react'
import { createRoot } from 'react-dom/client'

import { Graph, type GraphRef } from '@graphspotlight/react'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

import { hasNear } from './pixels'

const REST_DELAY_MS = 160

declare global {
  interface Window {
    cards: {
      look(x: number, y: number, zoom: number): Promise<void>
      /** The rest that comes when the camera stands still. */
      rest(): Promise<void>
      isMoving(): boolean
      /** Pixels that one picture has and the other one does not. */
      compare(a: string, b: string): Promise<number>
    }
  }
}

// The test decides when the camera rests.
let resting: (() => void) | undefined
const wait = window.setTimeout.bind(window)
window.setTimeout = ((callback: () => void, delay?: number) => {
  if (delay !== REST_DELAY_MS) return wait(callback, delay)
  resting = callback
  return 0
}) as typeof window.setTimeout

const COLUMNS = 24
const nodes = Array.from({ length: 480 }, (_, i) => ({
  id: `n${i}`,
  label: `${i}`,
  position: {
    x: ((i % COLUMNS) - COLUMNS / 2) * 150 + ((i * 37) % 40),
    y: (Math.floor(i / COLUMNS) - 10) * 110 + ((i * 53) % 40)
  }
}))
const edges = nodes.slice(1).map(({ id }, i) => ({
  id: `e${i}`,
  source: `n${i >> 1}`,
  target: id
}))

const frames = async () => {
  for (let i = 0; i < 3; i++)
    await new Promise((resolve) => requestAnimationFrame(resolve))
}
const ref = React.createRef<GraphRef>()

async function pixelsOf(url: string): Promise<ImageData> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

void loadLargeGraphTools().then(() => {
  createRoot(document.querySelector('#root')!).render(
    <Graph
      ref={ref}
      graph={{ nodes, edges }}
      layout={null}
      ariaLabel="Cards"
      style={{ width: 640, height: 480 }}
      defaultViewport={{ center: { x: 0, y: 0 }, zoom: 1 }}
      renderNode={() => (
        <div
          style={{
            width: 60,
            height: 30,
            boxSizing: 'border-box',
            border: '2px solid #1d4ed8',
            background: '#dbeafe'
          }}
        />
      )}
      onReady={() => {
        window.cards = {
          async look(x, y, zoom) {
            ref.current!.setViewport({ center: { x, y }, zoom })
            await frames()
          },
          async rest() {
            const callback = resting
            resting = undefined
            callback?.()
            await frames()
            // The last cards come and go in steps.
            await new Promise((resolve) => wait(resolve, 600))
          },
          isMoving: () => resting !== undefined,
          async compare(a, b) {
            const [from, to] = [await pixelsOf(a), await pixelsOf(b)]
            let wrong = 0
            for (let y = 0; y < from.height; y++)
              for (let x = 0; x < from.width; x++)
                if (!hasNear(from, to, x, y) || !hasNear(to, from, x, y))
                  wrong++
            return wrong
          }
        }
      }}
    />
  )
})
