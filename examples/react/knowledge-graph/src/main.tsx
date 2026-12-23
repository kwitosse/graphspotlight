import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../../shared/example-app.css'
import { App } from './App'
import { createSampleSource } from './neo4j/sampleSource'
import './style.css'

// Replace the sample with your own source, see README.md.
const source = createSampleSource()

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App source={source} />
  </StrictMode>
)
