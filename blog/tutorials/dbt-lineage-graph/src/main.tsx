import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import manifest from './data/manifest.json'
import runResults from './data/run_results.json'
import { buildLineage } from './lineage'
import './style.css'

const lineage = buildLineage(manifest, runResults)
const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App lineage={lineage} dark={dark} />
  </StrictMode>
)
