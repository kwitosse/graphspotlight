import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { runGraphExportJob } from '@graphspotlight/export-browser'

const place = (id, x, y) => ({
  id,
  label: id,
  position: { x, y }
})
const deliveries = {
  nodes: [
    place('Rotterdam', -330, 0),
    place('Antwerp', -330, 130),
    place('Cologne', -110, 80),
    place('Hanover', -60, -70),
    place('Berlin store', 170, -120),
    place('Leipzig store', 210, -20),
    place('Frankfurt store', 160, 80),
    place('Munich store', 160, 190)
  ],
  edges: [
    { source: 'Rotterdam', target: 'Hanover' },
    { source: 'Rotterdam', target: 'Cologne' },
    { source: 'Antwerp', target: 'Cologne' },
    { source: 'Hanover', target: 'Berlin store' },
    { source: 'Hanover', target: 'Leipzig store' },
    { source: 'Cologne', target: 'Frankfurt store' },
    { source: 'Cologne', target: 'Munich store' }
  ]
}

// Runs in Node.js, for example in a nightly job. No screen or web page needed.
const { artifacts } = await runGraphExportJob(
  {
    graphJson: JSON.stringify(deliveries),
    formats: ['png', 'svg', 'pdf'],
    pixelRatio: 2,
    padding: 32,
    paper: { preset: 'a4' },
    style: { nodeRadius: 24, fontSize: 20, nodeFill: '#9dbdf5' }
  },
  { executablePath: process.env.CHROMIUM_PATH }
)
for (const { format, bytes } of artifacts)
  await writeFile(`deliveries.${format}`, bytes)
