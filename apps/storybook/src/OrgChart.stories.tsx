import { useEffect, useRef, useState } from 'react'
import { Choice, Example } from './Example'
import { mountOrgChart, type Arrangement } from './recipes/org-chart'
import source from './recipes/org-chart?raw'

export default { title: 'Layouts/Trees and rings', id: 'org-chart' }

export const ArrangeACompany = {
  name: 'Arrange an organization chart',
  render: function ArrangeACompany() {
    const host = useRef<HTMLDivElement>(null)
    const view = useRef<ReturnType<typeof mountOrgChart>>()
    const [arrangement, setArrangement] = useState<Arrangement>('stacked')
    const [size, setSize] = useState<{ width: number; height: number }>()
    useEffect(() => {
      const mounted = mountOrgChart(host.current!, setSize)
      view.current = mounted
      return () => mounted.destroy()
    }, [])
    useEffect(() => {
      // Another choice ends a run that is still going.
      view.current!.arrange(arrangement).catch(() => undefined)
    }, [arrangement])
    return (
      <Example
        title="Arrange an organization chart"
        lead="Stack people under their team, or give each team its own part of a circle."
        hint="Choose One row and see how wide the same chart gets."
        guide="../docs/concepts/structural-layouts.html#stacked-leaves"
        source={source}
      >
        <div className="toolbar">
          <Choice
            label="Arrangement"
            options={[
              { value: 'auto', label: 'Automatic' },
              { value: 'stacked', label: 'Stacked' },
              { value: 'columns', label: 'Stacked, 4 per column' },
              { value: 'row', label: 'One row' },
              { value: 'subtree', label: 'Rings by team' },
              { value: 'even', label: 'Even rings' }
            ]}
            value={arrangement}
            onChange={setArrangement}
          />
        </div>
        <div
          ref={host}
          role="group"
          aria-label="Company"
          className="surface"
          style={{ position: 'relative' }}
        />
        <p role="status">
          {size && `${size.width} units wide, ${size.height} units high`}
        </p>
      </Example>
    )
  }
}
