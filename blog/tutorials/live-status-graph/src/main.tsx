import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { StatusMap } from './StatusMap'
import './style.css'

const open = (lastId: string) =>
  new EventSource(`/events?after=${encodeURIComponent(lastId)}`)
const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <StatusMap open={open} mode={dark ? 'dark' : 'light'} />
  </StrictMode>
)
