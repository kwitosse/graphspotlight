import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { mountSavedQueryDemo } from '../../../shared/saved-query-demo.js'
import '../../../shared/saved-query-demo.css'
function SavedQueries() {
  const host = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => mountSavedQueryDemo(host.current!), [])
  return <div ref={host} />
}
const root = createRoot(document.getElementById('app')!)
root.render(<SavedQueries />)
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) root.unmount()
})
