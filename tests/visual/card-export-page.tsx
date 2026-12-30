// Runs in the browser: files of a graph with React components as nodes, and
// graphs that start in a hidden tab.
import React from 'react'
import { createRoot } from 'react-dom/client'

import { createForceLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { exportGraphPdf } from '@graphspotlight/renderer/pdf'

const host = document.querySelector<HTMLElement>('#graph')!
let root = createRoot(host)
const ref = React.createRef<GraphRef>()
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

const card: React.CSSProperties = {
  width: 180,
  padding: 12,
  background: '#fff',
  border: '1px solid #94a3b8',
  borderRadius: 8
}

async function cards(): Promise<void> {
  const graph = {
    nodes: [
      { id: 'web', label: 'Web shop', position: { x: -220, y: -90 } },
      {
        id: 'orders',
        label: 'A service that takes orders and keeps their long history',
        position: { x: 60, y: 0 }
      },
      // Without a name, its id has to do.
      { id: 'database', label: null, position: { x: 260, y: 130 } }
    ],
    edges: [
      { id: 'a', source: 'web', target: 'orders', label: 7 },
      { id: 'b', source: 'orders', target: 'database', label: null }
    ]
  }
  root.render(
    <Graph
      ref={ref}
      graph={graph}
      style={{ width: 720, height: 440 }}
      renderNode={({ label }) => (
        <div style={card}>
          <b>{label}</b>
          <p>3 instances</p>
        </div>
      )}
    />
  )
  await wait(500)
}

/** Which nodes are in view after a hidden tab with `count` nodes opens. */
async function hiddenTab(
  count: number,
  isHidden = true
): Promise<{ inView: number; zoom: number; camera: unknown }> {
  root.unmount()
  root = createRoot(host)
  host.style.display = isHidden ? 'none' : ''
  const nodes = Array.from({ length: count }, (_, id) => ({ id }))
  const graph = {
    nodes,
    edges: nodes.slice(1).map(({ id }) => ({ source: id >> 1, target: id }))
  }
  const layout = createForceLayout()
  root.render(
    <Graph
      ref={ref}
      graph={graph}
      layout={layout}
      style={{ width: 720, height: 440 }}
    />
  )
  await wait(500)
  host.style.display = ''
  await wait(300)
  const { center, zoom, width, height } = ref.current!.getViewport()!
  const inView = ref
    .current!.getEngine()!
    .snapshot()
    .nodes.filter(
      ({ position: p }) =>
        p &&
        Math.abs(p.x - center.x) * zoom < width / 2 &&
        Math.abs(p.y - center.y) * zoom < height / 2
    ).length
  return { inView, zoom, camera: center }
}

/** Pixels with color in the middle of each node of the picture of the view. */
async function inkOfNodes(): Promise<number[]> {
  const image = new Image()
  image.src = api.png('viewport')
  await image.decode()
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  const { center, zoom, width, height } = ref.current!.getViewport()!
  canvas.width = width
  canvas.height = height
  context.drawImage(image, 0, 0, width, height)
  return ref
    .current!.getEngine()!
    .snapshot()
    .nodes.map(({ position: p }) => {
      const { data } = context.getImageData(
        (p!.x - center.x) * zoom + width / 2 - 60,
        (p!.y - center.y) * zoom + height / 2 - 12,
        120,
        24
      )
      return data.filter((value, at) => at % 4 === 1 && value < 140).length
    })
}

const api = {
  inkOfNodes,
  cards,
  hiddenTab,
  png: (scope: 'viewport' | 'graph') =>
    ref.current!.exportImage({ scope })!.dataUrl,
  svg: () => ref.current!.exportSvg({ scope: 'graph', scale: 'fit' })!.svg,
  pdf: async () => {
    const { blob } = await exportGraphPdf(ref.current!.getRenderer()!)
    return [...new Uint8Array(await blob.arrayBuffer())]
  }
}
declare global {
  interface Window {
    cardExport: typeof api
  }
}
window.cardExport = api
