import { useEffect, useRef, useState } from 'react'
import { mountEdgeLabelOrientation } from './recipes/edge-label-orientation'
import { Chrome } from './Chrome'

export default {
  title: 'Nodes and edges/Labels',
  id: 'edge-label-orientation',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const PathMidpoint = {
  name: 'Rotate labels along edges',
  render: function EdgeLabelOrientation() {
    const surface = useRef<HTMLDivElement>(null)
    const [follow, setFollow] = useState(true)
    const [footprint, setFootprint] = useState('')
    const [nativeOverlap, setNativeOverlap] = useState(false)
    useEffect(() => {
      if (!surface.current) return
      return mountEdgeLabelOrientation(
        surface.current,
        follow,
        setFootprint,
        nativeOverlap
      )
    }, [follow, nativeOverlap])
    return (
      <Chrome>
        <h1>Rotate labels along edges</h1>
        <label>
          <input
            type="checkbox"
            checked={follow}
            disabled={nativeOverlap}
            onChange={(event) => setFollow(event.target.checked)}
          />{' '}
          Align the label with the edge
        </label>
        <label>
          <input
            type="checkbox"
            checked={nativeOverlap}
            onChange={(event) => setNativeOverlap(event.target.checked)}
          />{' '}
          Allow overlapping native path labels
        </label>
        <output aria-label="Edge label orientation and bounds">
          {footprint}
        </output>
        <div
          ref={surface}
          style={{ width: '100%', maxWidth: 540, height: 260 }}
          aria-label="A request from UI to API"
        />
      </Chrome>
    )
  }
}
