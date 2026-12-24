import { useEffect, useState } from 'react'
import { createElkWorkerEngine } from '@graphspotlight/layout-elk'
import { Chrome, Source } from './Chrome'
import {
  qualifyHierarchicalPortPlacement,
  stockPortSupport,
  type PortDirection,
  type PortPlacement,
  type PortPlacementMode
} from './recipes/hierarchical-port-placement'
import source from './recipes/hierarchical-port-placement?raw'
import workerSource from './recipes/elk-arrangement-worker?raw'

export default {
  id: 'hierarchical-port-placement',
  title: 'Layouts/Ports',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Report = Awaited<ReturnType<typeof qualifyHierarchicalPortPlacement>>
type Applied = Extract<Report, { status: 'applied' }>

const modeLabels: Record<PortPlacementMode, string> = {
  fixed: 'Fixed outlets',
  swapped: 'Swap fixed outlets',
  alternative: 'Choose an allowed side',
  blocked: 'Require an occupied outlet'
}
const edgeColors: Record<string, string> = {
  payload: '#144c80',
  retry: '#983b18'
}

function Diagram({
  title,
  placement
}: {
  title: string
  placement: PortPlacement
}) {
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption>{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox={[-8, -8, placement.width + 16, placement.height + 16].join(
          ' '
        )}
        style={{
          display: 'block',
          width: '100%',
          background: '#f8fafc',
          borderRadius: 8
        }}
      >
        {placement.paths.map(({ id, from, to, points }) => (
          <polyline
            key={id}
            data-edge={id}
            data-from={from?.id}
            data-to={to?.id}
            points={points.map(({ x, y }) => x + ',' + y).join(' ')}
            fill="none"
            stroke={edgeColors[id] ?? '#516176'}
            strokeWidth={id === 'retry' ? 1.8 : 2.2}
            strokeDasharray={id === 'retry' ? '5 3' : undefined}
          />
        ))}
        {placement.boxes.map(({ id, x, y, width, height }) => (
          <g key={id}>
            <rect
              data-node={id}
              x={x}
              y={y}
              width={width}
              height={height}
              rx={4}
              fill="#dce9f8"
              stroke="#405672"
            />
            <text
              x={x + width / 2}
              y={y + height / 2}
              dominantBaseline="central"
              textAnchor="middle"
              fontSize={13}
              fill="#142338"
            >
              {id}
            </text>
          </g>
        ))}
        {placement.paths.flatMap(({ id, from, to }) =>
          [from, to].map(
            (port) =>
              port && (
                <circle
                  key={port.id}
                  data-port={port.id}
                  data-side={port.side}
                  cx={port.x}
                  cy={port.y}
                  r={3}
                  fill={edgeColors[id] ?? '#516176'}
                />
              )
          )
        )}
      </svg>
    </figure>
  )
}

export const CompareFixedPorts = {
  name: 'Order nodes by their ports',
  render: function HierarchicalPortPlacement() {
    const [direction, setDirection] = useState<PortDirection>('LR')
    const [mode, setMode] = useState<PortPlacementMode>('fixed')
    const [status, setStatus] = useState('Laying out the pipeline…')
    const [applied, setApplied] = useState<Applied>()

    useEffect(() => {
      let current = true
      setStatus('Laying out the pipeline…')
      const worker = new Worker(
        new URL('./recipes/elk-arrangement-worker.ts', import.meta.url),
        { type: 'module' }
      )
      const elk = createElkWorkerEngine(worker)
      worker.addEventListener('error', () => elk.dispose(), { once: true })
      void qualifyHierarchicalPortPlacement(elk, direction, mode).then(
        (report) => {
          if (!current) return
          const reason = report.rejected[0]?.reason
          if (report.status === 'unsupported') {
            setStatus(
              'Unsupported (' +
                report.direction +
                '). ' +
                reason +
                ' The previous diagram is retained.'
            )
          } else {
            setApplied(report)
            setStatus(
              (reason ? 'Preferred assignment rejected. ' + reason + ' ' : '') +
                'Applied ' +
                report.profile +
                ' (' +
                report.direction +
                ').'
            )
          }
        },
        (error: unknown) => {
          if (current)
            setStatus('Could not place the pipeline. ' + String(error))
        }
      )
      return () => {
        current = false
        elk.dispose()
        worker.terminate()
      }
    }, [direction, mode])

    return (
      <Chrome>
        <h1>Order nodes by their ports</h1>
        <p>
          Swap the two outlets and Review and Archive change places too. The
          comparison graph ignores ports, so its order stays the same.
        </p>
        <div className="catalog-controls">
          <label>
            Orientation{' '}
            <select
              value={direction}
              onChange={(event) =>
                setDirection(event.target.value as PortDirection)
              }
            >
              <option value="LR">Left to right</option>
              <option value="TB">Top to bottom</option>
            </select>
          </label>
          <label>
            Port requirement{' '}
            <select
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as PortPlacementMode)
              }
            >
              {Object.entries(modeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p role="status" aria-label="Placement result">
          {status}
        </p>
        {applied && (
          <>
            <p>
              Showing {applied.direction} with {applied.profile}. Copy exits{' '}
              {applied.placed.paths[2].from?.side}. Payload is blue; retry is
              dashed.
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
                gap: 16
              }}
            >
              <Diagram
                title="Node-endpoint comparison"
                placement={applied.control}
              />
              <Diagram
                title="Port-aware placement"
                placement={applied.placed}
              />
            </div>
          </>
        )}
        <p>
          Stock adapter port requirements are {stockPortSupport.status}. This
          fixture uses direct ELK JSON in an application-owned worker.{' '}
          <a href="../docs/guides/hierarchical-port-placement.html">
            Recipe boundaries
          </a>
          {' · '}
          <a href="./third-party/elkjs-0.12.1/SOURCE.txt">
            ELK source and licenses
          </a>
        </p>
        <Source source={source} />
        <Source source={workerSource} label="ELK module Worker source" />
      </Chrome>
    )
  }
}
