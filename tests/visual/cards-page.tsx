// Runs in the browser: React components as nodes, with edges between them.
import React from 'react'
import { createRoot } from 'react-dom/client'

import type { GraphStyleRules } from '@graphspotlight/engine'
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
      /** Paints the canvas again, whatever shows the edges now. */
      paint(): Promise<void>
      hover(edge: string | null): Promise<void>
      camera(): { x: number; y: number; zoom: number }
      /** What moves instead of the canvas. */
      picture(): 'vectors' | 'pixels' | null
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
// The page can ask for more than plain lines.
const isRich = document.body.dataset.edges === 'rich'
const edges = nodes.slice(1).flatMap(({ id }, i) => {
  const edge = {
    id: `e${i}`,
    source: isRich ? `n${Math.max(0, i - (i % 3) * COLUMNS)}` : `n${i >> 1}`,
    target: id
  }
  if (!isRich) return [edge]
  return [
    { ...edge, ...(i % 4 === 0 && { label: `Edge ${i}` }) },
    // Two edges between the same nodes are curves.
    ...(i % 5 === 0 ? [{ ...edge, id: `second-${i}` }] : []),
    ...(i % 50 === 0 ? [{ id: `loop-${i}`, source: id, target: id }] : [])
  ]
})
const styleRules: GraphStyleRules = {
  edges: [
    {
      id: 'dashed',
      when: ({ id }) => /[37]$/.test(String(id)),
      appearance: {
        edge: { strokeDash: [6, 4], stroke: '#b91c1c', strokeWidth: 2 }
      }
    },
    {
      id: 'opaque',
      when: ({ id }) => /[15]$/.test(String(id)),
      appearance: { edge: { opacity: 1, stroke: '#047857', strokeWidth: 3 } }
    }
  ]
}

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
      styleRules={isRich ? styleRules : undefined}
      ariaLabel="Cards"
      style={{ width: 640, height: 480 }}
      defaultViewport={{ center: { x: 0, y: 0 }, zoom: 1 }}
      renderNode={() => (
        <div
          style={{
            width: 60,
            height: 30,
            boxSizing: 'border-box',
            // Pale, because a border between two pixels is blurred in a move.
            border: `2px solid ${isRich ? '#dbeafe' : '#1d4ed8'}`,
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
          async paint() {
            const renderer: unknown = ref.current!.getRenderer()
            ;(renderer as { invalidateLayers(): void }).invalidateLayers()
            await frames()
          },
          async hover(edge) {
            const engine = ref.current!.getEngine()!
            engine.setInteractionState({ hoveredEdgeId: edge })
            engine.render()
            await frames()
            // A new look fades in.
            await new Promise((resolve) => wait(resolve, 250))
          },
          camera() {
            const { center, zoom } = ref.current!.getEngine()!.getViewport()
            return { ...center, zoom }
          },
          picture() {
            const frame = [
              ...document.querySelectorAll<HTMLElement>('[aria-hidden]')
            ].find(
              (element) =>
                element.style.display !== 'none' &&
                (element.shadowRoot || element.querySelector(':scope > canvas'))
            )
            if (!frame) return null
            return frame.shadowRoot ? 'vectors' : 'pixels'
          },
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
