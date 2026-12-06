import { useEffect, useRef } from 'react'
import { mountPreparedPlacement } from './prepared-placement-view.js'

export function PreparedPlacement() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (root.current) return mountPreparedPlacement(root.current)
  }, [])
  return <div ref={root} />
}
