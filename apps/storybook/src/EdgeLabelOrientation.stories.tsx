import { useEffect, useRef, useState } from 'react'
import { mountEdgeLabelOrientation } from './recipes/edge-label-orientation'
import { Chrome } from './Chrome'

export default {
  title: 'Edges and labels/Edge label orientation',
  id: 'edge-label-orientation'
}

export const PathMidpoint = {
  name: 'Follow a dependency edge',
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
        <h1>Follow a dependency edge</h1>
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
