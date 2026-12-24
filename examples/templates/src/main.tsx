import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../shared/example-app.css'
import { App } from './App'
import './style.css'

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
