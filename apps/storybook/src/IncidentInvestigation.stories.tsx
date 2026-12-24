import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { mountIncidentInvestigation } from './recipes/incident-investigation'
import source from './recipes/incident-investigation?raw'
import style from './recipes/incident-investigation.css?raw'
import temporal from '../../../examples/shared/temporal-window?raw'

export default {
  title: 'Analysis/Dependencies',
  id: 'incident-investigation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const HarborHandover = {
  name: 'Trace an outage across map, time and log',
  render: function HarborHandover() {
    const root = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (root.current) return mountIncidentInvestigation(root.current)
    }, [])
    return (
      <Chrome>
        <div ref={root} />
        <Source source={source} label="Host recipe" />
        <Source source={style} label="Host styles" />
        <Source source={temporal} label="Shared UTC helper" />
      </Chrome>
    )
  }
}
