import { createRoot } from 'react-dom/client'

// React runtime alone: subtracting this from react-graph isolates Graphora's share.
createRoot(document.querySelector('#root')!).render(
  <div
    className="graph"
    ref={() => {
      document.body.dataset.ready = 'true'
    }}
  >
    <canvas width="8" height="8" />
  </div>
)
