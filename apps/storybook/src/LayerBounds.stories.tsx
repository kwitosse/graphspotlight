import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountArea } from './recipes/layer-bounds'
import source from './recipes/layer-bounds?raw'

export default {
  title: 'Nodes and edges/Annotations',
  id: 'layer-bounds'
}

export const KeepADrawingInView = {
  name: 'Keep your own drawing in view',
  render: function KeepADrawingInView() {
    const host = useRef<HTMLDivElement>(null)
    const area = useRef<ReturnType<typeof mountArea>>()
    const [text, setText] = useState('')
    useEffect(() => {
      const mounted = mountArea(host.current!, setText)
      area.current = mounted
      return () => mounted.dispose()
    }, [])
    return (
      <Chrome>
        <h1>Keep your own drawing in view</h1>
        <p>
          The blue area is larger than the cities in it. The layer returns its
          size, so fitting the view and exporting an image show all of it. Turn
          this off to see the area cut off.
        </p>
        <label>
          <input
            type="checkbox"
            defaultChecked
            onChange={(event) =>
              area.current?.reserveRoom(event.target.checked)
            }
          />{' '}
          Make room for the area
        </label>
        <div
          ref={host}
          role="img"
          aria-label="Cities in Europe"
          style={{ width: '100%', height: 320 }}
        />
        <p role="status">{text}</p>
        <Source source={source} />
      </Chrome>
    )
  }
}
