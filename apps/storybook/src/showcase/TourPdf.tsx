import { useState } from 'react'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook } from './look'

const city = (id: string, label: string, x: number, y: number) => ({
  id,
  label,
  position: { x, y }
})
/** Stops of a band, each with the name that people there use. */
const tour = {
  nodes: [
    city('berlin', 'Berlin', -300, -90),
    city('athens', 'Αθήνα', -150, 40),
    city('cairo', 'القاهرة', 0, 130),
    city('mumbai', 'मुंबई', 150, 60),
    city('tokyo', '東京', 300, -40),
    city('sydney', 'Sydney', 200, -150),
    city('sao-paulo', 'São Paulo', -20, -110)
  ],
  edges: [
    ['berlin', 'athens'],
    ['athens', 'cairo'],
    ['cairo', 'mumbai'],
    ['mumbai', 'tokyo'],
    ['tokyo', 'sydney'],
    ['sydney', 'sao-paulo'],
    ['sao-paulo', 'berlin']
  ].map(([source, target]) => ({ id: source + target, source, target }))
}

type Paper = 'drawing' | 'sheet' | 'poster'

export function TourPdf() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [status, setStatus] = useState('')
  const [paper, setPaper] = useState<Paper>('drawing')

  async function download() {
    // The code for PDF files loads with the first click.
    const { exportGraphPdf } = await import('@graphspotlight/renderer/pdf')
    const pdf = await exportGraphPdf(view!, {
      scope: 'graph',
      // A poster is larger than one sheet, so it continues on the next ones.
      scale: paper === 'poster' ? 3 : 'fit',
      ...(paper === 'sheet' && { pages: { format: 'a4', maxPages: 1 } }),
      ...(paper === 'poster' && { pages: { format: 'a4' } }),
      padding: 24,
      backgroundColor: getComputedStyle(document.querySelector('.surface')!)
        .backgroundColor,
      title: 'World tour'
      // Pass font files in "fonts" to turn every name into real letters.
    })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(pdf.blob)
    link.download = 'world-tour.pdf'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    const pictures = pdf.textPictures.map(({ text }) => text).join(', ')
    setStatus(
      `${Math.ceil(pdf.blob.size / 1024)} KB, pages: ${pdf.columns * pdf.rows}. Drawn as pictures, because no ` +
        `font was passed: ${pictures}`
    )
  }

  return (
    <>
      <div className="toolbar">
        <label>
          Paper{' '}
          <select
            value={paper}
            onChange={(event) => setPaper(event.target.value as Paper)}
          >
            <option value="drawing">As large as the graph</option>
            <option value="sheet">One A4 page</option>
            <option value="poster">Poster of A4 pages</option>
          </select>
        </label>
        <button
          type="button"
          data-primary
          disabled={!view}
          onClick={() => void download()}
        >
          Download PDF
        </button>
        <output aria-live="polite">{status}</output>
      </div>
      <Graph
        className="surface"
        ariaLabel="Stops of a world tour"
        graph={tour}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        fitToViewOnLayout={{ padding: 32, extent: 'rendered', maxZoom: 1.6 }}
        onReady={setView}
      />
    </>
  )
}
