import { useEffect, useId, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  measureMicrocharts,
  microchartLegend,
  microchartServices,
  mountNodeMicrocharts,
  workloads,
  type ChartMode
} from './recipes/node-microcharts'
import source from './recipes/node-microcharts?raw'

export default {
  id: 'node-microcharts',
  title: 'Nodes and edges/Badges and charts',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const modeNames = { ring: 'Segmented ring', bars: 'Bar profile' }
const tableSpacing = { borderSpacing: '0.75rem 0.25rem' }
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('en', {
  style: 'percent',
  maximumFractionDigits: 1
})

function download(name: string, url: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
}

export const CompareWorkloads = {
  name: 'Show charts inside nodes',
  render: function CompareWorkloads() {
    const host = useRef<HTMLDivElement>(null)
    const graph = useRef<ReturnType<typeof mountNodeMicrocharts>>()
    const [selected, setSelected] = useState('gateway')
    const [mode, setMode] = useState<ChartMode>('ring')
    const [measurements, setMeasurements] =
      useState<ReturnType<typeof measureMicrocharts>>()
    const [status, setStatus] = useState('')
    const chartChoice = useId()
    const serviceChoice = useId()

    useEffect(() => {
      if (!host.current) return
      const sample = mountNodeMicrocharts(host.current, setSelected)
      graph.current = sample
      return () => {
        graph.current = undefined
        sample.destroy()
      }
    }, [])

    const service =
      microchartServices.find(({ id }) => id === selected) ??
      microchartServices[0]
    const { distribution } = service

    return (
      <Chrome>
        <h1>Show charts inside nodes</h1>
        <p>
          Rings and bars use the same service shares, from 0 to 100%. Pick a
          card or choose a service to read its exact counts. Charts group
          workloads after the first three under Other.
        </p>
        <div className="catalog-controls">
          <div>
            <label htmlFor={chartChoice}>Chart</label>{' '}
            <select
              id={chartChoice}
              value={mode}
              onChange={(event) => {
                const next = event.target.value as ChartMode
                setMode(next)
                graph.current?.setMode(next)
              }}
            >
              <option value="ring">Segmented ring</option>
              <option value="bars">Bar profile</option>
            </select>
          </div>
          <button type="button" onClick={() => graph.current?.zoom(1)}>
            Zoom 1×
          </button>
          <button type="button" onClick={() => graph.current?.zoom(1.25)}>
            Zoom 1.25×
          </button>
        </div>
        <div
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Service workload graph"
          style={{ height: 360, minWidth: 0 }}
          ref={host}
        />
        <ul
          aria-label="Chart legend"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            paddingInlineStart: 0,
            listStyle: 'none'
          }}
        >
          {microchartLegend.map(({ label, color }) => (
            <li key={label}>
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  background: color,
                  width: 14,
                  height: 14,
                  border: '1px solid #fff',
                  marginInlineEnd: 5
                }}
              />
              {label}
            </li>
          ))}
        </ul>
        <div>
          <label htmlFor={serviceChoice}>Read a service</label>{' '}
          <select
            id={serviceChoice}
            value={selected}
            onChange={(event) => graph.current?.select(event.target.value)}
          >
            {microchartServices.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <p role="status">
          {service.label}.{' '}
          {distribution.state === 'missing'
            ? 'A count is missing. Shares are unavailable.'
            : distribution.state === 'zero'
              ? 'Zero total. Shares are unavailable.'
              : number.format(distribution.total!) + ' total requests.'}
        </p>
        <table style={tableSpacing}>
          <caption>{service.label} workload counts</caption>
          <thead>
            <tr>
              <th scope="col">Workload</th>
              <th scope="col">Count</th>
              <th scope="col">Share</th>
            </tr>
          </thead>
          <tbody>
            {distribution.values.map((value, index) => (
              <tr key={workloads[index]}>
                <th scope="row">{workloads[index]}</th>
                <td>{value === null ? 'Missing' : number.format(value)}</td>
                <td>
                  {distribution.state === 'ready'
                    ? percent.format(value! / distribution.total!)
                    : 'Unavailable'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="catalog-controls">
          <button
            type="button"
            onClick={() => {
              try {
                const png = graph.current!.png()
                download('service-workloads.png', png.dataUrl)
                setStatus('PNG exported.')
              } catch {
                setStatus('PNG export failed.')
              }
            }}
          >
            Download PNG
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                const svg = graph.current!.svg()
                download(
                  'service-workloads.svg',
                  'data:image/svg+xml;charset=utf-8,' +
                    encodeURIComponent(svg.svg)
                )
                setStatus('SVG exported.')
              } catch {
                setStatus('SVG export failed.')
              }
            }}
          >
            Download SVG
          </button>
          <button
            type="button"
            onClick={() => setMeasurements(measureMicrocharts(document))}
          >
            Compare drawing cost
          </button>
        </div>
        {status && <p role="status">{status}</p>}
        <p>
          PNG includes the charts. SVG uses the same chart geometry as vectors.
          The exact-value table stays on this page.
        </p>
        {measurements && (
          <>
            <p>
              Four services per batch. Median per batch from nine samples of 40
              repeats, after three warm-up samples. Draw time measures Canvas
              commands, excluding display presentation.
            </p>
            <table style={tableSpacing}>
              <caption>Local chart timing</caption>
              <thead>
                <tr>
                  <th scope="col">Chart</th>
                  <th scope="col">Marks</th>
                  <th scope="col">Prepare (ms)</th>
                  <th scope="col">Draw (ms)</th>
                </tr>
              </thead>
              <tbody>
                {measurements.map(({ mode, marks, prepareMs, drawMs }) => (
                  <tr key={mode}>
                    <th scope="row">{modeNames[mode]}</th>
                    <td>{marks}</td>
                    <td>{prepareMs.toFixed(3)}</td>
                    <td>{drawMs.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
