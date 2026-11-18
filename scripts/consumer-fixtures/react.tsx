/* global document, window */
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import type { GraphRef } from '@graphora/react'
import { GraphClient } from './GraphClient.js'
import { graph } from './graph.js'
import { inspect } from './probe.js'
import './style.css'

const ref = React.createRef<GraphRef>()
const root = createRoot(document.querySelector('#root')!)
root.render(<GraphClient ref={ref} graph={graph} />)
window.consumerFixture = {
  read: () => inspect(ref.current?.getEngine() ?? null),
  dispose: () => root.unmount()
}
window.addEventListener('pagehide', () => window.consumerFixture.dispose(), {
  once: true
})
