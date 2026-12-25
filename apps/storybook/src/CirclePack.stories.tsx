import { useEffect, useRef, useState } from 'react'
import { Choice, Example } from './Example'
import { mountCirclePack } from './recipes/circle-pack'
import source from './recipes/circle-pack?raw'

export default { title: 'Layouts/Trees and rings', id: 'circle-pack' }

export const ArrangeByFolder = {
  name: 'Arrange circles inside circles',
  render: function ArrangeByFolder() {
    const host = useRef<HTMLDivElement>(null)
    const view = useRef<ReturnType<typeof mountCirclePack>>()
    const [size, setSize] = useState<'lines' | 'equal'>('lines')
    useEffect(() => {
      const mounted = mountCirclePack(host.current!)
      view.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Example
        title="Arrange circles inside circles"
        lead="Every folder is a circle around its files, just large enough to hold them."
        hint="Choose Equal and watch the folders adapt to the number of files."
        guide="../docs/concepts/structural-layouts.html#circles-inside-circles"
        source={source}
      >
        <div className="toolbar">
          <Choice
            label="File size"
            options={[
              { value: 'lines', label: 'Lines of code' },
              { value: 'equal', label: 'Equal' }
            ]}
            value={size}
            onChange={(next) => {
              setSize(next)
              view.current?.arrange(next === 'lines')
            }}
          />
        </div>
        <div
          ref={host}
          role="group"
          aria-label="Files inside their folders"
          className="surface"
          style={{ position: 'relative' }}
        />
      </Example>
    )
  }
}
