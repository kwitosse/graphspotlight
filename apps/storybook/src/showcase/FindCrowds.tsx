import { useMemo, useState } from 'react'
import { computeDensityGrid } from '@graphspotlight/layer-density'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  type CanvasGraphLayer
} from '@graphspotlight/renderer'
import { Choice } from '../Example'
import { useLook } from './look'

/** Name, x, y, number of rides that start here and how far they spread. */
const districts = [
  ['Old Town', -90, -40, 420, 75],
  ['Central Station', 80, 10, 300, 45],
  ['University', -330, 60, 220, 60],
  ['Harbour', 330, -80, 160, 70],
  ['Stadium', 260, 120, 110, 40],
  ['Suburbs', 0, 0, 190, 260]
] as const

/** Repeatable random numbers, so that every visit shows the same map. */
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const spread = () => random() + random() + random() + random() - 2

const graph = {
  nodes: districts.flatMap(([name, x, y, rides, size]) => [
    ...Array.from({ length: rides }, (_, index) => ({
      id: name + index,
      position: {
        x: x + spread() * size * 1.7,
        y: y + spread() * size * (name === 'Suburbs' ? 0.7 : 1.2)
      }
    })),
    ...(name === 'Suburbs'
      ? []
      : [{ id: name, label: name, position: { x, y } }])
  ]),
  edges: []
}
const levels = [0.08, 0.18, 0.32, 0.5, 0.72]

/** Smooth hills under the nodes: the more nodes nearby, the higher. */
function contourLayer(rgb: string): CanvasGraphLayer {
  return {
    id: 'crowds',
    type: 'canvas',
    order: 'underlay',
    coordinates: 'screen',
    draw(context, { snapshot, viewport, worldToScreen }) {
      const { cells, worldCellSize: size } = computeDensityGrid(snapshot, {
        cellSize: 16
      })
      // Spread every cell over its surroundings, then read a regular grid.
      const step = 8
      const columns = Math.ceil(viewport.width / step) + 1
      const rows = Math.ceil(viewport.height / step) + 1
      const heights = new Float32Array(columns * rows)
      const reach = Math.min(34, viewport.width / 30)
      for (const { bounds, value } of cells) {
        const at = worldToScreen({
          x: bounds.minX + size / 2,
          y: bounds.minY + size / 2
        })
        const [left, top] = [at.x / step, at.y / step]
        const span = (reach * 2.5) / step
        for (
          let row = Math.max(0, Math.ceil(top - span));
          row < Math.min(rows, top + span);
          row++
        )
          for (
            let column = Math.max(0, Math.ceil(left - span));
            column < Math.min(columns, left + span);
            column++
          ) {
            const squared =
              ((column - left) ** 2 + (row - top) ** 2) * step ** 2
            heights[row * columns + column] +=
              value * Math.exp(-squared / (2 * reach ** 2))
          }
      }
      const highest = Math.max(...heights)
      const height = (column: number, row: number) =>
        heights[row * columns + column] / highest

      // Fill and outline the area above each level, one small square at a time.
      for (const level of levels) {
        const area = new Path2D()
        const line = new Path2D()
        for (let row = 0; row < rows - 1; row++)
          for (let column = 0; column < columns - 1; column++) {
            const corners = [
              [column, row],
              [column + 1, row],
              [column + 1, row + 1],
              [column, row + 1]
            ]
            const inside: number[][] = []
            const crossings: number[][] = []
            corners.forEach(([x, y], index) => {
              const [nextX, nextY] = corners[(index + 1) % 4]
              const [here, next] = [height(x, y), height(nextX, nextY)]
              if (here >= level) inside.push([x, y])
              if (here >= level !== next >= level) {
                const part = (level - here) / (next - here)
                const crossing = [
                  x + (nextX - x) * part,
                  y + (nextY - y) * part
                ]
                inside.push(crossing)
                crossings.push(crossing)
              }
            })
            inside.forEach(([x, y], index) =>
              area[index ? 'lineTo' : 'moveTo'](x * step, y * step)
            )
            crossings.forEach(([x, y], index) =>
              line[index % 2 ? 'lineTo' : 'moveTo'](x * step, y * step)
            )
          }
        context.fillStyle = `rgb(${rgb} / 14%)`
        context.fill(area)
        context.strokeStyle = `rgb(${rgb} / 75%)`
        context.lineWidth = 1.25
        context.stroke(line)
      }
    }
  }
}

export function FindCrowds() {
  const look = useLook()
  const [view, setView] = useState<'contours' | 'points'>('contours')
  const rendererFactory = useMemo(
    () => () => {
      const renderer = new CanvasGraphRenderer({ labels: { minZoom: 0 } })
      if (view === 'contours')
        renderer.addLayer(
          contourLayer(look.mode === 'dark' ? '255 178 92' : '205 84 0')
        )
      return renderer
    },
    [look, view]
  )
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'ride',
          appearance: {
            node: { fill: look.tones.blue.stroke, strokeWidth: 0, radius: 1.6 }
          }
        },
        {
          id: 'place',
          when: ({ label }: { label?: string }) => label !== undefined,
          appearance: { node: { fill: 'transparent' } }
        }
      ]
    }),
    [look]
  )

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Show"
          options={[
            { value: 'contours', label: 'Contours' },
            { value: 'points', label: 'Rides only' }
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Where bike rides start in a city"
        graph={graph}
        theme={look.theme}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 8 }}
      />
    </>
  )
}
