import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import {
  colorMode,
  watchColorMode
} from '../../../examples/shared/product-appearance'
import { StatusMap } from '../../tutorials/live-status-graph/src/StatusMap'
import { burst, change, openSimulated, setOnline } from './simulated-server'
import '../../../examples/shared/product.css'
import './style.css'

const root = document.documentElement
const watch = (changed: () => void) => watchColorMode(root, changed)

function Demo() {
  const mode = useSyncExternalStore(watch, () => colorMode(root))
  const [running, setRunning] = useState(true)
  const [connected, setConnected] = useState(true)

  useEffect(() => {
    if (!running) return
    const timer = setInterval(change, 2000)
    return () => clearInterval(timer)
  }, [running])

  function toggleConnection() {
    setOnline(!connected)
    setConnected(!connected)
  }

  return (
    <>
      <h1 className="visually-hidden">Live service status, simulated</h1>
      <div className="toolbar">
        <button type="button" onClick={burst}>
          Send 200 changes
        </button>
        <button type="button" onClick={toggleConnection}>
          {connected ? 'Cut the connection' : 'Restore the connection'}
        </button>
        <button type="button" onClick={() => setRunning(!running)}>
          {running ? 'Pause changes' : 'Resume changes'}
        </button>
        <p className="hint">Simulated in this page. No server is contacted.</p>
      </div>
      <StatusMap open={openSimulated} mode={mode} />
    </>
  )
}

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <Demo />
  </StrictMode>
)
