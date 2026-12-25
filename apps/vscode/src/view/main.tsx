import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../../../examples/shared/example-app.css'
import '../../../../examples/react/repo-map/src/style.css'
import { App } from './app'
import './view.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
