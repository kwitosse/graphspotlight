import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../shared/example-app.css'
import { App } from './App'
import { samples } from './samples'
import { readDraft, readShareHash } from './share'
import { readStoredDraft } from './storage'
import './style.css'

async function start() {
  const shared = await readShareHash(location.hash)
  const stored = readDraft(readStoredDraft())
  createRoot(document.querySelector('#root')!).render(
    <StrictMode>
      <App
        start={shared ?? stored ?? samples[0]!}
        origin={shared ? 'link' : stored ? 'own' : 'sample'}
      />
    </StrictMode>
  )
}
void start()
