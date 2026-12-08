import { createRoot } from 'react-dom/client'
import {
  inspectOutageView,
  NetworkOutage
} from '../../../../apps/storybook/src/recipes/network-outage.js'

const host = document.getElementById('network-outage')
if (host)
  createRoot(host).render(<NetworkOutage onGraphReady={inspectOutageView} />)
